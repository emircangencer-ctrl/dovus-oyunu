/**
 * Küçük WebGL2 sprite çizici: tüm çizim ekran kartında, aynı dokudan gelen kareler tek çağrıda (toplu çizim).
 * - Dokular bir kez yüklenir, her karede yeniden gönderilmez.
 * - Kıspet rengi gölgelendiricide boyanır: renk başına ayrı sayfa kopyası gerekmez.
 * - Ön-çarpımlı alfa; normal ve toplamsal (ışık) karışım.
 */

export type Tex = { tex: WebGLTexture; w: number; h: number };
export type Rgb = readonly [number, number, number];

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
precision mediump float;
uniform sampler2D uTex;
uniform sampler2D uMask;
uniform bool uUseMask;
in vec2 vUv; in vec4 vCol; in vec4 vTint;
out vec4 o;
void main() {
  vec4 c = texture(uTex, vUv);
  if (uUseMask && vTint.a > 0.5 && c.a > 0.0) {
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

export type QuadOpts = {
  /** yatay aynala (hedef kutusu içinde) */
  flip?: boolean;
  /** saydamlık 0..1 */
  alpha?: number;
  /** toplamsal (ışık) karışım */
  add?: boolean;
  /** kıspet maskesi (kaynak ile aynı yerleşimde) ve boya rengi */
  mask?: Tex | null;
  tint?: Rgb | null;
};

export type SpriteOpts = {
  /** dönüş (radyan, merkez etrafında) */
  rot?: number;
  alpha?: number;
  flip?: boolean;
  /** renk çarpanı 0..1 */
  rgb?: Rgb;
  /** 1: normal örtme, 0: tamamen ışık gibi eklenir */
  cover?: number;
};

export class Gl {
  readonly gl: WebGL2RenderingContext;
  private readonly uRes: WebGLUniformLocation | null;
  private readonly uUseMask: WebGLUniformLocation | null;
  private readonly data = new Float32Array(MAX_QUADS * 4 * FLOATS);
  private n = 0;
  private curTex: Tex | null = null;
  private curMask: Tex | null = null;
  private curAdd = false;
  private resW = 1920;
  private resH = 1080;
  readonly white: Tex;
  /** son karedeki çizim çağrısı sayısı (ölçüm için) */
  calls = 0;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
      desynchronized: true,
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
    this.uRes = gl.getUniformLocation(p, 'uRes');
    this.uUseMask = gl.getUniformLocation(p, 'uUseMask');
    gl.uniform1i(gl.getUniformLocation(p, 'uTex'), 0);
    gl.uniform1i(gl.getUniformLocation(p, 'uMask'), 1);

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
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
    for (let q = 0, v = 0; q < idx.length; q += 6, v += 4) {
      idx.set([v, v + 1, v + 2, v, v + 2, v + 3], q);
    }
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);
    const w = new Uint8Array([255, 255, 255, 255]);
    const t = gl.createTexture();
    if (!t) throw new Error('doku yok');
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, w);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    this.white = { tex: t, w: 1, h: 1 };
  }

  /** Görseli ekran kartına bir kez yükle. red: tek kanallı maske (1 bayt/piksel). */
  texture(src: TexImageSource, opts: { nearest?: boolean; red?: boolean } = {}): Tex {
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
    const w = 'width' in src ? Number(src.width) : 1;
    const h = 'height' in src ? Number(src.height) : 1;
    return { tex: t, w, h };
  }

  /** Yeni kare: hedef ekran, ekranı temizle. */
  begin(w: number, h: number): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.setRes(w, h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.calls = 0;
  }

  setRes(w: number, h: number): void {
    this.flush();
    this.resW = w;
    this.resH = h;
    this.gl.viewport(0, 0, w, h);
    this.gl.uniform2f(this.uRes, w, h);
  }

  private state(t: Tex, mask: Tex | null, add: boolean): void {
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
  ): void {
    const d = this.data;
    const o = this.n * 4 * FLOATS;
    const tr = tint ? tint[0] : 0;
    const tg = tint ? tint[1] : 0;
    const tb = tint ? tint[2] : 0;
    const tm = tint ? 1 : 0;
    // köşeler: sol-üst, sağ-üst, sağ-alt, sol-alt (dizi üretmeden, çöp toplayıcıya iş çıkarmadan)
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
  }

  /** Dokudan bir parça çiz (kaynak: sx,sy,sw,sh piksel; hedef: dx,dy,dw,dh). */
  quad(
    t: Tex,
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
    this.state(t, o.mask ?? null, o.add ?? false);
    const a = o.alpha ?? 1;
    let u0 = sx / t.w;
    let u1 = (sx + sw) / t.w;
    if (o.flip) [u0, u1] = [u1, u0];
    this.push(dx, dy, dx + dw, dy + dh, u0, sy / t.h, u1, (sy + sh) / t.h, a, a, a, a, o.tint ?? null);
  }

  /** Bütün dokuyu çiz. */
  image(t: Tex, dx: number, dy: number, o: QuadOpts = {}): void {
    this.quad(t, 0, 0, t.w, t.h, dx, dy, t.w, t.h, o);
  }

  /**
   * Dokudan bir parçayı merkezi (cx,cy) olacak şekilde w×h boyutunda, rot radyan döndürerek çiz.
   * rgb: renk çarpanı; cover: 1 normal örtme, 0'a indikçe ışık gibi üstüne eklenir (karışım durumu değişmez).
   */
  sprite(
    t: Tex,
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
    const v0 = sy / t.h;
    const v1 = (sy + sh) / t.h;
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
  }

  /** Düz renkli dikdörtgen (r,g,b 0..1). */
  rect(x: number, y: number, w: number, h: number, r: number, g: number, b: number, a = 1, add = false): void {
    if (x > this.resW || y > this.resH || x + w < 0 || y + h < 0) return;
    this.state(this.white, null, add);
    this.push(x, y, x + w, y + h, 0, 0, 1, 1, r * a, g * a, b * a, a, null);
  }

  flush(): void {
    if (this.n === 0) return;
    const gl = this.gl;
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.n * 4 * FLOATS);
    gl.drawElements(gl.TRIANGLES, this.n * 6, gl.UNSIGNED_SHORT, 0);
    this.calls++;
    this.n = 0;
  }

  /** Ara hedef (piksel kipi için): küçük dokuya çiz, sonra keskin büyüt. */
  target(size: number): { tex: Tex; fb: WebGLFramebuffer } {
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
    return { tex: { tex: t, w: size, h: size }, fb };
  }

  bindTarget(fb: WebGLFramebuffer | null, w: number, h: number, clear: boolean): void {
    this.flush();
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    this.setRes(w, h);
    if (clear) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  }

  /** Ekran kartının işi bitirmesini bekle (yalnızca ölçüm için). */
  finish(): void {
    this.flush();
    const px = new Uint8Array(4);
    this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, px);
  }
}

/** '#rrggbb' → [r,g,b] 0..1 */
export function hex(c: string): Rgb {
  const n = Number.parseInt(c.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
