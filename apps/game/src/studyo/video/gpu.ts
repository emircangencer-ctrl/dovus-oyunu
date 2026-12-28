/** Video işleme için küçük WebGL2 yardımcısı: tam ekran geçişler, doku ve hedefler. İşçide (OffscreenCanvas) çalışır. */

const VS = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

export type Kind = 'rgba8' | 'rgba16f' | 'r8';
export type Surface = { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number };
type Value = number | readonly number[] | WebGLTexture;

export class Gpu {
  readonly gl: WebGL2RenderingContext;
  private readonly programs = new Map<string, WebGLProgram>();
  private readonly surfaces: Surface[] = [];

  constructor() {
    const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(1, 1) : document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('Bu tarayıcı ekran kartını (WebGL2) kullanamıyor: videodan ekleme açılamaz.');
    if (!(gl as WebGL2RenderingContext).getExtension('EXT_color_buffer_float'))
      throw new Error('Ekran kartı gereken biçimi desteklemiyor: videodan ekleme açılamaz.');
    this.gl = gl as WebGL2RenderingContext;
    this.gl.bindVertexArray(this.gl.createVertexArray());
    this.gl.pixelStorei(this.gl.UNPACK_ALIGNMENT, 1);
    this.gl.pixelStorei(this.gl.PACK_ALIGNMENT, 1);
  }

  /** Boş doku; `near`: komşu ortalaması alınmaz. */
  texture(near = false): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    const f = near ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  surface(w: number, h: number, kind: Kind): Surface {
    const gl = this.gl;
    const tex = this.texture();
    gl.texStorage2D(gl.TEXTURE_2D, 1, kind === 'rgba8' ? gl.RGBA8 : kind === 'r8' ? gl.R8 : gl.RGBA16F, w, h);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const s = { tex, fb, w, h };
    this.surfaces.push(s);
    return s;
  }

  drop(s: Surface): void {
    this.gl.deleteFramebuffer(s.fb);
    this.gl.deleteTexture(s.tex);
    this.surfaces.splice(this.surfaces.indexOf(s), 1);
  }

  /** Görüntüyü dokuya yükler (video karesi, bitmap); renk dönüştürmesi yalnız videonun kendi etiketiyle. */
  upload(t: WebGLTexture, src: TexImageSource): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
  }

  uploadBytes(t: WebGLTexture, w: number, h: number, data: Uint8Array, channels: 1 | 4): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (channels === 1) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  }

  /** Bir geçiş: `fs` (GLSL gövdesi, `uv` ve `o` hazır) hedefe çizilir. Dokular ve sayılar adlarıyla verilir. */
  pass(fs: string, to: Surface, uniforms: Record<string, Value>, w = to.w, h = to.h): void {
    const gl = this.gl;
    let p = this.programs.get(fs);
    if (!p) {
      p = this.compile(fs);
      this.programs.set(fs, p);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
    gl.viewport(0, 0, w, h);
    gl.useProgram(p);
    let unit = 0;
    for (const [name, v] of Object.entries(uniforms)) {
      const loc = gl.getUniformLocation(p, name);
      if (typeof v === 'number') gl.uniform1f(loc, v);
      else if (Array.isArray(v)) {
        if (v.length === 2) gl.uniform2f(loc, v[0], v[1]);
        else if (v.length === 3) gl.uniform3f(loc, v[0], v[1], v[2]);
        else gl.uniform4f(loc, v[0], v[1], v[2], v[3]);
      } else {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, v as WebGLTexture);
        gl.uniform1i(loc, unit++);
      }
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Satır sırası dokununkiyle aynıdır (video dokusunda üst satır önce). */
  read(s: Surface, w = s.w, h = s.h, out = new Uint8Array(w * h * 4)): Uint8Array<ArrayBuffer> {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.fb);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out);
    return out as Uint8Array<ArrayBuffer>;
  }

  private compile(fs: string): WebGLProgram {
    const gl = this.gl;
    const p = gl.createProgram();
    const src = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
in vec2 uv; out vec4 o;
float ease(float a, float b, float x) { return smoothstep(a, b, x); }
${fs}`;
    for (const [type, text] of [
      [gl.VERTEX_SHADER, VS],
      [gl.FRAGMENT_SHADER, src],
    ] as const) {
      const s = gl.createShader(type);
      if (!s) throw new Error('gölgelendirici yok');
      gl.shaderSource(s, text);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const logs = (gl.getAttachedShaders(p) ?? []).map((s) => gl.getShaderInfoLog(s)).join('\n');
      throw new Error(`gölgelendirici derlenemedi: ${gl.getProgramInfoLog(p)} ${logs}`);
    }
    return p;
  }

  dispose(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
