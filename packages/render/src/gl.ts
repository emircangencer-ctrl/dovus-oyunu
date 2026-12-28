/**
 * WebGL2 toplu çizici: aynı dokudan gelen dörtgenler tek çağrıda. Dokular bir kez yüklenir; kıspet rengi
 * gölgelendiricide boyanır; ön-çarpımlı alfa; normal ve toplamsal karışım. Karede bellek ayırmaz.
 */

import { BlockEncoder } from './bc';
import { GpuTimer } from './timer';
import type { QuadOpts, RenderStats, Rgb, SpriteOpts, SpriteRenderer, Target, Tex, TextureOpts } from './types';

interface GlTex extends Tex {
  readonly tex: WebGLTexture;
  /** ara hedef dokuları ters satır sırasıyla saklanır; okurken dikey çevrilir */
  readonly flipY: boolean;
}

interface GlTarget extends Target {
  readonly tex: GlTex;
  readonly fb: WebGLFramebuffer;
}

const MAX_QUADS = 4096;
const FLOATS = 12; // x y u v | r g b a | tr tg tb tm

const VS = `#version 300 es
in vec2 aPos; in vec2 aUv; in vec4 aCol; in vec4 aTint;
uniform vec2 uRes;
out vec2 vUv; out vec4 vCol; out vec4 vTint;
void main() {
  vec2 p = aPos / uRes * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
  vUv = aUv; vCol = aCol; vTint = aTint;
}`;

const FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform sampler2D uMask;
uniform bool uUseMask;
in vec2 vUv; in vec4 vCol; in vec4 vTint;
out vec4 o;
void main() {
  // piksel art örneklemesi (vTint.a = 2): her ölçekte keskin, kayarken titremeyen pikseller (doğrusal süzgeçle).
  // Türev dalın dışında alınır (dal içinde tanımsız); asıl hesap yalnız piksel art dörtgenlerinde yapılır.
  vec2 duv = fwidth(vUv);
  vec2 uv = vUv;
  if (vTint.a > 1.5) {
    vec2 size = vec2(textureSize(uTex, 0));
    vec2 tx = vUv * size;
    vec2 seam = floor(tx + 0.5);
    uv = (seam + clamp((tx - seam) / max(duv * size, vec2(1e-5)), -0.5, 0.5)) / size;
  }
  vec4 c = texture(uTex, uv);
  if (uUseMask && vTint.a > 0.5 && vTint.a < 1.5 && c.a > 0.0) {
    float m = texture(uMask, vUv).r;
    if (m > 0.0) {
      vec3 rgb = c.rgb / c.a;
      float lum = dot(rgb, vec3(0.3, 0.59, 0.11));
      float b2 = min(1.0, lum * 2.6 + 0.12);
      float spec = max(0.0, lum - 0.35) * 1.4;
      vec3 nc = min(vec3(1.0), vTint.rgb * b2 + spec);
      c.rgb = mix(rgb, nc, m) * c.a;
    }
  }
  o = c * vCol;
}`;

export interface GlOptions {
  /**
   * Düşük gecikmeli tuval (`desynchronized`). Varsayılan kapalı: Windows'ta Chrome bu kipte tuvali bileştiriciyi
   * atlayıp doğrudan ekrana verir; her karede temizleyip yeniden çizdiğimiz için ekran yarım ya da boş kareyi
   * gösterebiliyor (dövüşte karakter, seyirci, balon "kaybolup geliyordu"). Açmak yalnız ölçüm/deneme içindir.
   */
  readonly lowLatency?: boolean;
  /** Yazılımla çizen cihazda da sıkıştır (yalnız ölçüm; orada kazanç yok, yükleme uzar). */
  readonly forceCompress?: boolean;
}

export class GlRenderer implements SpriteRenderer {
  readonly kind = 'webgl2' as const;
  readonly gl: WebGL2RenderingContext;
  private readonly uRes: WebGLUniformLocation | null;
  private readonly uUseMask: WebGLUniformLocation | null;
  private readonly data = new Float32Array(MAX_QUADS * 4 * FLOATS);
  private readonly timer: GpuTimer | null;
  private readonly white: GlTex;
  private readonly px = new Uint8Array(4);
  private readonly program: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject | null;
  private readonly encoder: BlockEncoder | null;
  /** sıkıştırma işleri sırayla (aynı anda tek ham sayfa bellekte) */
  private jobs: Promise<unknown> = Promise.resolve();
  private view: [number, number] = [1, 1];
  private bound: WebGLFramebuffer | null = null;
  private n = 0;
  private curTex: GlTex | null = null;
  private curMask: GlTex | null = null;
  private curAdd = false;
  private resW = 1;
  private resH = 1;
  /** tek nesne, yerinde güncellenir (okumak bellek ayırmaz) */
  private readonly s: { calls: number; quads: number; uploads: number; gpuMs: number | null } = {
    calls: 0,
    quads: 0,
    uploads: 0,
    gpuMs: null,
  };

  constructor(
    readonly canvas: HTMLCanvasElement,
    opts: GlOptions = {},
  ) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
      desynchronized: opts.lowLatency ?? false,
    });
    if (!gl) throw new Error('WEBGL2_YOK');
    this.gl = gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type);
      if (!s) throw new Error('gölgelendirici yok');
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'derleme');
      return s;
    };
    const p = gl.createProgram();
    if (!p) throw new Error('program yok');
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'bağlama');
    gl.useProgram(p);
    this.program = p;
    this.uRes = gl.getUniformLocation(p, 'uRes');
    this.uUseMask = gl.getUniformLocation(p, 'uUseMask');
    gl.uniform1i(gl.getUniformLocation(p, 'uTex'), 0);
    gl.uniform1i(gl.getUniformLocation(p, 'uMask'), 1);

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const vbo = gl.createBuffer();
    if (!vbo) throw new Error('tampon yok');
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    const stride = FLOATS * 4;
    const attr = (name: string, size: number, off: number) => {
      const loc = gl.getAttribLocation(p, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off * 4);
    };
    attr('aPos', 2, 0);
    attr('aUv', 2, 2);
    attr('aCol', 4, 4);
    attr('aTint', 4, 8);
    const idx = new Uint16Array(MAX_QUADS * 6);
    for (let q = 0, v = 0; q < idx.length; q += 6, v += 4) idx.set([v, v + 1, v + 2, v, v + 2, v + 3], q);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);
    const t = gl.createTexture();
    if (!t) throw new Error('doku yok');
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    this.white = { tex: t, w: 1, h: 1, flipY: false };
    this.timer = GpuTimer.create(gl);
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    this.gpuName = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    this.software = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(this.gpuName);
    this.encoder = this.software && !opts.forceCompress ? null : BlockEncoder.create(gl);
    this.compressed = this.encoder !== null;
  }

  /** kodlayıcı derlenemezse ilk yüklemede false olur */
  compressed: boolean;

  /** ekran kartının adı (sürücünün bildirdiği) */
  readonly gpuName: string;
  /** çizim yazılımla mı (gerçek ekran kartı yok) */
  readonly software: boolean;

  get stats(): RenderStats {
    return this.s;
  }

  texture(src: TexImageSource, opts: TextureOpts = {}): Tex {
    const gl = this.gl;
    const t = gl.createTexture();
    if (!t) throw new Error('doku yok');
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !opts.red);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    if (opts.red) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, src);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
    const f = opts.nearest ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    this.curTex = null;
    this.s.uploads++;
    const w = 'width' in src ? Number(src.width) : 1;
    const h = 'height' in src ? Number(src.height) : 1;
    const out: GlTex = { tex: t, w, h, flipY: false };
    return out;
  }

  compress(src: TexImageSource, opts: TextureOpts = {}): Promise<Tex> {
    const job = this.jobs.then(() => this.compressNow(src, opts));
    this.jobs = job.catch(() => {});
    return job;
  }

  private async compressNow(src: TexImageSource, opts: TextureOpts): Promise<Tex> {
    const raw = this.texture(src, opts) as GlTex;
    if ('close' in src) src.close();
    if (!this.encoder || !(await this.encoder.ready())) {
      this.compressed = false;
      return raw;
    }
    try {
      const p = await this.encoder.encode(raw.tex, raw.w, raw.h, Boolean(opts.red), (work) => this.outside(work));
      const out: GlTex = { tex: p.tex, w: p.w, h: p.h, flipY: false };
      return out;
    } finally {
      this.release(raw);
    }
  }

  /** Toplu çizimin dışında ekran kartı işi: bekleyen dörtgenler gönderilir, sonra çizim durumu geri kurulur. */
  private outside(work: () => void): void {
    this.flush();
    const gl = this.gl;
    try {
      work();
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bound);
      gl.viewport(0, 0, this.view[0], this.view[1]);
      gl.enable(gl.BLEND);
      gl.useProgram(this.program);
      gl.bindVertexArray(this.vao);
      this.curTex = null;
    }
  }

  release(t: Tex): void {
    const g = t as GlTex;
    if (g === this.white) return;
    this.flush();
    if (this.curTex === g) this.curTex = null;
    if (this.curMask === g) this.curMask = null;
    this.gl.deleteTexture(g.tex);
  }

  begin(w: number, h: number): void {
    const gl = this.gl;
    const ms = this.timer?.poll();
    if (ms !== undefined && ms !== null) this.s.gpuMs = ms;
    this.timer?.begin();
    this.bound = null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.setRes(w, h, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.s.calls = 0;
    this.s.quads = 0;
  }

  end(): void {
    this.flush();
    this.timer?.end();
  }

  /** w×h mantıksal koordinat, vw×vh hedefin gerçek pikseli (mantıksal alan hedefin tamamına yayılır). */
  private setRes(w: number, h: number, vw: number, vh: number): void {
    this.flush();
    this.resW = w;
    this.resH = h;
    this.view[0] = vw;
    this.view[1] = vh;
    this.gl.viewport(0, 0, vw, vh);
    this.gl.uniform2f(this.uRes, w, h);
  }

  private state(t: GlTex, mask: GlTex | null, add: boolean): void {
    if (t === this.curTex && mask === this.curMask && add === this.curAdd && this.n < MAX_QUADS) return;
    this.flush();
    const gl = this.gl;
    if (t !== this.curTex) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
    }
    if (mask !== this.curMask) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, mask ? mask.tex : null);
      gl.uniform1i(this.uUseMask, mask ? 1 : 0);
    }
    if (add !== this.curAdd) gl.blendFunc(gl.ONE, add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    this.curTex = t;
    this.curMask = mask;
    this.curAdd = add;
  }

  private push(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    r: number,
    g: number,
    b: number,
    a: number,
    tint: Rgb | null,
    mode: number,
  ): void {
    const d = this.data;
    const o = this.n * 4 * FLOATS;
    const tr = tint ? tint[0] : 0;
    const tg = tint ? tint[1] : 0;
    const tb = tint ? tint[2] : 0;
    const tm = mode;
    for (let i = 0; i < 4; i++) {
      const k = o + i * FLOATS;
      const right = i === 1 || i === 2;
      const bottom = i >= 2;
      d[k] = right ? x1 : x0;
      d[k + 1] = bottom ? y1 : y0;
      d[k + 2] = right ? u1 : u0;
      d[k + 3] = bottom ? v1 : v0;
      d[k + 4] = r;
      d[k + 5] = g;
      d[k + 6] = b;
      d[k + 7] = a;
      d[k + 8] = tr;
      d[k + 9] = tg;
      d[k + 10] = tb;
      d[k + 11] = tm;
    }
    this.n++;
    this.s.quads++;
  }

  quad(
    tex: Tex,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
    o: QuadOpts = {},
  ): void {
    if (dx > this.resW || dy > this.resH || dx + dw < 0 || dy + dh < 0) return;
    const t = tex as GlTex;
    this.state(t, (o.mask as GlTex | null | undefined) ?? null, o.add ?? false);
    const a = o.alpha ?? 1;
    let u0 = sx / t.w;
    let u1 = (sx + sw) / t.w;
    if (o.flip) [u0, u1] = [u1, u0];
    let v0 = sy / t.h;
    let v1 = (sy + sh) / t.h;
    if (t.flipY) [v0, v1] = [1 - v0, 1 - v1];
    const tint = o.tint ?? null;
    this.push(dx, dy, dx + dw, dy + dh, u0, v0, u1, v1, a, a, a, a, tint, o.pixel ? 2 : tint ? 1 : 0);
  }

  sprite(
    tex: Tex,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    cx: number,
    cy: number,
    w: number,
    h: number,
    o: SpriteOpts = {},
  ): void {
    const hw = w / 2;
    const hh = h / 2;
    const ext = Math.abs(hw) + Math.abs(hh);
    if (cx - ext > this.resW || cy - ext > this.resH || cx + ext < 0 || cy + ext < 0) return;
    const t = tex as GlTex;
    this.state(t, null, false);
    const a = o.alpha ?? 1;
    const c = o.rgb;
    const r = c ? c[0] * a : a;
    const g = c ? c[1] * a : a;
    const b = c ? c[2] * a : a;
    const al = a * (o.cover ?? 1);
    const cs = Math.cos(o.rot ?? 0);
    const sn = Math.sin(o.rot ?? 0);
    let u0 = sx / t.w;
    let u1 = (sx + sw) / t.w;
    if (o.flip) [u0, u1] = [u1, u0];
    let v0 = sy / t.h;
    let v1 = (sy + sh) / t.h;
    if (t.flipY) [v0, v1] = [1 - v0, 1 - v1];
    const d = this.data;
    const off = this.n * 4 * FLOATS;
    for (let i = 0; i < 4; i++) {
      const k = off + i * FLOATS;
      const right = i === 1 || i === 2;
      const bottom = i >= 2;
      const lx = right ? hw : -hw;
      const ly = bottom ? hh : -hh;
      d[k] = cx + lx * cs - ly * sn;
      d[k + 1] = cy + lx * sn + ly * cs;
      d[k + 2] = right ? u1 : u0;
      d[k + 3] = bottom ? v1 : v0;
      d[k + 4] = r;
      d[k + 5] = g;
      d[k + 6] = b;
      d[k + 7] = al;
      d[k + 8] = 0;
      d[k + 9] = 0;
      d[k + 10] = 0;
      d[k + 11] = 0;
    }
    this.n++;
    this.s.quads++;
  }

  image(t: Tex, dx: number, dy: number, o: QuadOpts = {}): void {
    this.quad(t, 0, 0, t.w, t.h, dx, dy, t.w, t.h, o);
  }

  rect(x: number, y: number, w: number, h: number, r: number, g: number, b: number, a = 1, add = false): void {
    if (x > this.resW || y > this.resH || x + w < 0 || y + h < 0) return;
    this.state(this.white, null, add);
    this.push(x, y, x + w, y + h, 0, 0, 1, 1, r * a, g * a, b * a, a, null, 0);
  }

  flush(): void {
    if (this.n === 0) return;
    const gl = this.gl;
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.n * 4 * FLOATS);
    gl.drawElements(gl.TRIANGLES, this.n * 6, gl.UNSIGNED_SHORT, 0);
    this.s.calls++;
    this.n = 0;
  }

  target(size: number): Target {
    const gl = this.gl;
    const t = gl.createTexture();
    const fb = gl.createFramebuffer();
    if (!t || !fb) throw new Error('ara hedef yok');
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.curTex = null;
    const out: GlTarget = { tex: { tex: t, w: size, h: size, flipY: true }, fb, size };
    return out;
  }

  bindTarget(target: Target | null, w: number, h: number, clear: boolean): void {
    this.flush();
    const gl = this.gl;
    this.bound = target ? (target as GlTarget).fb : null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bound);
    if (target) this.setRes(w, h, target.size, target.size);
    else this.setRes(w, h, gl.drawingBufferWidth, gl.drawingBufferHeight);
    if (clear) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  }

  finish(): void {
    this.flush();
    this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, this.px);
  }
}
