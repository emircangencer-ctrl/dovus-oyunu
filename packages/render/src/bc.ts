/**
 * Doku sıkıştırma ekran kartında: renk BC7 (piksel başına 1 bayt), maske yarı çözünürlükte BC4 (sayfa pikseli
 * başına 1/8 bayt). Sıkıştırmasız RGBA + maske 5 bayttı. Kaynak dilim dilim kodlanır; dilimler arasında ekran kartı
 * beklenir (çit), ana iş parçacığı durmaz. Saf WebGL2; çizicinin durumunu çağıran geri kurar.
 */

/** kaynak boyutu bu katlara yuvarlanır: blok 4, maske yarı çözünürlükte, maske çıktısı iki blok birlikte */
export const PAD_W = 16;
export const PAD_H = 8;
/** bir dilimin kaynak satırı */
const STRIP = 512;
/** gölgelendirici derlemesi en çok bu kadar beklenir */
const COMPILE_MS = 15_000;

const VS = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0), 0.0, 1.0); }`;

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uSrc; uniform int uRow;
out uvec4 o;
vec4 at(ivec2 p) { return texelFetch(uSrc, min(p, textureSize(uSrc, 0) - 1), 0) * 255.0; }
`;

/**
 * BC7, üç kip: 6 (tek doğru, 16 ara değer), 1 (opak blok, iki bölge), 7 (saydam kenarlı blok, iki bölge). İki bölgeli
 * kipler dış hat gibi üç renkli blokları kurtarır (yalnız kip 6 ile kenarlar 7 dB daha kötü). Bölge şekli, ana eksenden
 * artan hataya göre 32 hazır şekilden seçilir; uçlar en küçük kareyle düzeltilir; daha az hatalı kip yazılır.
 * Bilerek dizi yazmadan: Windows'ta (D3D) gölgelendirici derleyicisi değişken sıralı dizi yazmada çok yavaşlıyor.
 */
const FS7 = `${HEAD}
const uint PART[32] = uint[32](
  52428u, 34952u, 61166u, 60616u, 51328u, 65260u, 65224u, 60544u,
  51200u, 65516u, 65152u, 59392u, 65512u, 65280u, 65520u, 61440u,
  63248u, 142u, 28928u, 2254u, 140u, 29456u, 12544u, 36046u,
  2188u, 12560u, 26214u, 13932u, 6120u, 4080u, 29070u, 14748u
);
vec4 px[16];
vec4 E0, E1;     // çözülmüş uçlar
uvec4 Q0, Q1;    // yazılacak uçlar
uint P0, P1;

int fixup(int p) {
  if (p < 17 || p == 23) return 15;
  return p == 18 || p == 21 || p == 22 || p == 25 || p == 28 || p == 29 ? 8 : 2;
}

vec4 mid(float k, float n) {
  float w = floor(k * 64.0 / n + 0.5);
  return floor((E0 * (64.0 - w) + E1 * w + 32.0) / 64.0);
}

/** pikselin en yakın ara değeri (izdüşüm ve iki komşusu); x: sıra, y: hata */
vec2 pick(vec4 v, float n) {
  vec4 d = E1 - E0;
  float len = dot(d, d);
  float g = len > 0.0 ? clamp(floor(dot(v - E0, d) / len * n + 0.5), 0.0, n) : 0.0;
  vec4 r = mid(g, n) - v;
  vec2 best = vec2(g, dot(r, r));
  if (g > 0.0) { r = mid(g - 1.0, n) - v; float e = dot(r, r); if (e < best.y) best = vec2(g - 1.0, e); }
  if (g < n) { r = mid(g + 1.0, n) - v; float e = dot(r, r); if (e < best.y) best = vec2(g + 1.0, e); }
  return best;
}

/** ucu \`top\` basamaklı ızgaraya oturtur (p biti sabit) */
uvec4 snap(vec4 e, float p, float top) {
  return uvec4(clamp(floor((e / 255.0 * (top * 2.0 + 1.0) - p) * 0.5 + 0.5), 0.0, top));
}
vec4 open7(uvec4 q, uint p) { return vec4(q * 2u + p); }
vec4 open6(uvec4 q, uint p) { uvec4 v = q * 2u + p; return vec4(v << 1 | v >> 6); }
vec4 open5(uvec4 q, uint p) { uvec4 v = q * 2u + p; return vec4(v << 2 | v >> 4); }
vec4 opened(uvec4 q, uint p, int mode) { return mode == 6 ? open7(q, p) : mode == 1 ? vec4(open6(q, p).rgb, 255.0) : open5(q, p); }
float topOf(int mode) { return mode == 6 ? 127.0 : mode == 1 ? 63.0 : 31.0; }

/** iki ucu kipin duyarlığına indirir: p biti ya uç başına ya (kip 1) bölge başına en az hatayla seçilir */
void quantize(vec4 e0, vec4 e1, int mode, bool solid) {
  float top = topOf(mode);
  uvec4 a0 = snap(e0, 0.0, top), a1 = snap(e0, 1.0, top), b0 = snap(e1, 0.0, top), b1 = snap(e1, 1.0, top);
  vec4 d;
  d = opened(a0, 0u, mode) - e0; float ea0 = dot(d, d);
  d = opened(a1, 1u, mode) - e0; float ea1 = dot(d, d);
  d = opened(b0, 0u, mode) - e1; float eb0 = dot(d, d);
  d = opened(b1, 1u, mode) - e1; float eb1 = dot(d, d);
  P0 = ea1 < ea0 ? 1u : 0u;
  P1 = eb1 < eb0 ? 1u : 0u;
  if (mode == 1) { P0 = ea1 + eb1 < ea0 + eb0 ? 1u : 0u; P1 = P0; }
  if (mode == 6 && solid) { P0 = 1u; P1 = 1u; }
  Q0 = P0 == 1u ? a1 : a0;
  Q1 = P1 == 1u ? b1 : b0;
  if (mode == 6 && solid) { Q0.a = 127u; Q1.a = 127u; }
  E0 = opened(Q0, P0, mode);
  E1 = opened(Q1, P1, mode);
}

/** \`side\` bölgesinin (part bitleri) uçlarını bulur; genel E, Q, P'ye yazar, toplam hatayı döndürür */
float fit(uint part, uint side, int mode, bool solid) {
  float n = mode == 6 ? 15.0 : mode == 1 ? 7.0 : 3.0;
  float c = 0.0;
  vec4 mean = vec4(0.0);
  for (int i = 0; i < 16; i++) if ((part >> i & 1u) == side) { c += 1.0; mean += px[i]; }
  mean /= c;
  mat4 cov = mat4(0.0);
  for (int i = 0; i < 16; i++) if ((part >> i & 1u) == side) { vec4 d = px[i] - mean; cov += outerProduct(d, d); }
  vec4 ax = vec4(cov[0][0], cov[1][1], cov[2][2], cov[3][3]) + 0.01;
  ax = cov * ax + ax * 0.001;
  for (int i = 0; i < 6; i++) { ax /= max(max(abs(ax.x), abs(ax.y)), max(max(abs(ax.z), abs(ax.w)), 1e-6)); ax = cov * ax + ax * 0.001; }
  ax /= max(length(ax), 1e-6);
  float t0 = 1e9, t1 = -1e9;
  for (int i = 0; i < 16; i++) if ((part >> i & 1u) == side) { float t = dot(px[i] - mean, ax); t0 = min(t0, t); t1 = max(t1, t); }
  vec4 e0 = clamp(mean + ax * t0, 0.0, 255.0), e1 = clamp(mean + ax * t1, 0.0, 255.0);
  float best = 1e9;
  vec4 bE0 = e0, bE1 = e1;
  uvec4 bQ0 = uvec4(0u), bQ1 = uvec4(0u);
  uint bP0 = 0u, bP1 = 0u;
  for (int r = 0; r < 3; r++) {
    quantize(e0, e1, mode, solid);
    float err = 0.0, aa = 0.0, bb = 0.0, ab = 0.0;
    vec4 xa = vec4(0.0), xb = vec4(0.0);
    for (int i = 0; i < 16; i++) if ((part >> i & 1u) == side) {
      vec2 k = pick(px[i], n);
      err += k.y;
      float w1 = k.x / n, w0 = 1.0 - w1;
      aa += w0 * w0; bb += w1 * w1; ab += w0 * w1;
      xa += px[i] * w0; xb += px[i] * w1;
    }
    if (err < best) { best = err; bE0 = E0; bE1 = E1; bQ0 = Q0; bQ1 = Q1; bP0 = P0; bP1 = P1; }
    float det = aa * bb - ab * ab;
    if (abs(det) > 1e-4) {
      e0 = clamp((xa * bb - xb * ab) / det, 0.0, 255.0);
      e1 = clamp((xb * aa - xa * ab) / det, 0.0, 255.0);
    }
  }
  E0 = bE0; E1 = bE1; Q0 = bQ0; Q1 = bQ1; P0 = bP0; P1 = bP1;
  return best;
}

/** bağlayıcı pikselin en üst biti yazılmaz: 1 ise uçlar yer değiştirir */
void anchor(int i, float n) {
  if (pick(px[i], n).x * 2.0 <= n) return;
  vec4 e = E0; E0 = E1; E1 = e;
  uvec4 q = Q0; Q0 = Q1; Q1 = q;
  uint p = P0; P0 = P1; P1 = p;
}

/** değeri 128 bitlik bloğa \`at\` konumundan yazar */
void put(int at, uint v) {
  int s = at & 31;
  uint lo = v << s, hi = s == 0 ? 0u : v >> (32 - s);
  if (at < 32) { o.x |= lo; o.y |= hi; }
  else if (at < 64) { o.y |= lo; o.z |= hi; }
  else if (at < 96) { o.z |= lo; o.w |= hi; }
  else o.w |= lo;
}

/** bölgenin bir şekle göre ana eksenden artan hatası */
float spread(uint part, uint side) {
  float c = 0.0;
  vec4 mean = vec4(0.0);
  for (int i = 0; i < 16; i++) if ((part >> i & 1u) == side) { c += 1.0; mean += px[i]; }
  mean /= c;
  mat4 cov = mat4(0.0);
  for (int i = 0; i < 16; i++) if ((part >> i & 1u) == side) { vec4 d = px[i] - mean; cov += outerProduct(d, d); }
  vec4 dg = vec4(cov[0][0], cov[1][1], cov[2][2], cov[3][3]);
  vec4 ax = cov * (dg + 0.01);
  for (int i = 0; i < 3; i++) ax = cov * (ax / max(length(ax), 1e-6));
  return dg.x + dg.y + dg.z + dg.w - length(ax);
}

void main() {
  ivec2 b = ivec2(gl_FragCoord.xy) * 4 + ivec2(0, uRow);
  float loA = 255.0, hiA = 0.0;
  for (int i = 0; i < 16; i++) { px[i] = at(b + ivec2(i & 3, i >> 2)); loA = min(loA, px[i].a); hiA = max(hiA, px[i].a); }
  o = uvec4(64u, 0u, 0u, 0u);
  if (hiA < 0.5) return;
  bool solid = loA > 254.5;
  float e6 = fit(0u, 0u, 6, solid);
  vec4 sE0 = E0, sE1 = E1;
  uvec4 sQ0 = Q0, sQ1 = Q1;
  uint sP0 = P0, sP1 = P1;
  if (e6 > 24.0) {
    int bestP = 0;
    float bestS = 1e12;
    for (int p = 0; p < 32; p++) { float s = spread(PART[p], 0u) + spread(PART[p], 1u); if (s < bestS) { bestS = s; bestP = p; } }
    int mode = solid ? 1 : 7;
    float n = mode == 1 ? 7.0 : 3.0;
    int bits = mode == 1 ? 6 : 5;
    int ib = mode == 1 ? 3 : 2;
    uint part = PART[bestP];
    float err = fit(part, 0u, mode, solid);
    if (err < e6) {
      anchor(0, n);
      vec4 aE0 = E0, aE1 = E1;
      uvec4 aQ0 = Q0, aQ1 = Q1;
      uint aP0 = P0, aP1 = P1;
      err += fit(part, 1u, mode, solid);
      if (err < e6) {
        int fx = fixup(bestP);
        anchor(fx, n);
        o = uvec4(0u);
        int w = mode + 1;
        put(mode, 1u);
        put(w, uint(bestP)); w += 6;
        for (int c = 0; c < (mode == 1 ? 3 : 4); c++) {
          put(w, aQ0[c]); put(w + bits, aQ1[c]); put(w + 2 * bits, Q0[c]); put(w + 3 * bits, Q1[c]);
          w += 4 * bits;
        }
        if (mode == 1) { put(w, aP0); put(w + 1, P0); w += 2; }
        else { put(w, aP0); put(w + 1, aP1); put(w + 2, P0); put(w + 3, P1); w += 4; }
        vec4 cE0 = E0, cE1 = E1;
        for (int i = 0; i < 16; i++) {
          bool second = (part >> i & 1u) == 1u;
          E0 = second ? cE0 : aE0;
          E1 = second ? cE1 : aE1;
          put(w, uint(pick(px[i], n).x));
          w += i == 0 || i == fx ? ib - 1 : ib;
        }
        return;
      }
    }
  }
  E0 = sE0; E1 = sE1; Q0 = sQ0; Q1 = sQ1; P0 = sP0; P1 = sP1;
  anchor(0, 15.0);
  int w = 7;
  for (int c = 0; c < 4; c++) { put(w, Q0[c]); put(w + 7, Q1[c]); w += 14; }
  put(63, P0);
  put(64, P1);
  put(65, uint(pick(px[0], 15.0).x));
  for (int i = 1; i < 16; i++) put(64 + 4 * i, uint(pick(px[i], 15.0).x));
}`;

/** BC4: yarı çözünürlükte (dört pikselin ortalaması) tek kanal; çıktı pikseli yan yana iki blok. */
const FS4 = `${HEAD}
uvec2 block(ivec2 b) {
  float v[16];
  float lo = 255.0, hi = 0.0;
  for (int i = 0; i < 16; i++) {
    ivec2 p = (b + ivec2(i & 3, i >> 2)) * 2;
    v[i] = (at(p).r + at(p + ivec2(1, 0)).r + at(p + ivec2(0, 1)).r + at(p + ivec2(1, 1)).r) * 0.25;
    lo = min(lo, v[i]); hi = max(hi, v[i]);
  }
  float r0 = floor(hi + 0.5), r1 = floor(lo + 0.5);
  uvec2 w = uvec2(uint(r0) | uint(r1) << 8, 0u);
  if (r0 <= r1) return w;
  for (int i = 0; i < 16; i++) {
    int k = int(clamp(floor((r0 - v[i]) / (r0 - r1) * 7.0 + 0.5), 0.0, 7.0));
    uint q = k == 0 ? 0u : k == 7 ? 1u : uint(k + 1);
    int at0 = 16 + 3 * i;
    if (at0 < 32) { w.x |= q << at0; if (at0 > 29) w.y |= q >> (32 - at0); }
    else w.y |= q << (at0 - 32);
  }
  return w;
}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy) * ivec2(8, 4) + ivec2(0, uRow);
  o = uvec4(block(c), block(c + ivec2(4, 0)));
}`;

export type Packed = { tex: WebGLTexture; w: number; h: number };

export class BlockEncoder {
  private readonly p7: WebGLProgram;
  private readonly p4: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject | null;
  private usable: Promise<boolean> | null = null;

  /** `EXT_texture_compression_bptc` ve `EXT_texture_compression_rgtc` yoksa null. */
  static create(gl: WebGL2RenderingContext): BlockEncoder | null {
    const b7 = gl.getExtension('EXT_texture_compression_bptc');
    const b4 = gl.getExtension('EXT_texture_compression_rgtc');
    if (!b7 || !b4) return null;
    return new BlockEncoder(gl, b7.COMPRESSED_RGBA_BPTC_UNORM_EXT, b4.COMPRESSED_RED_RGTC1_EXT);
  }

  private constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly f7: number,
    private readonly f4: number,
  ) {
    this.p7 = this.program(FS7);
    this.p4 = this.program(FS4);
    this.vao = gl.createVertexArray();
  }

  /** Derlemeyi başlatır, sonucunu beklemez (sürücü arka planda derleyebilsin). */
  private program(fs: string): WebGLProgram {
    const gl = this.gl;
    const p = gl.createProgram();
    for (const [type, src] of [
      [gl.VERTEX_SHADER, VS],
      [gl.FRAGMENT_SHADER, fs],
    ] as const) {
      const s = gl.createShader(type);
      if (!s) throw new Error('gölgelendirici yok');
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    return p;
  }

  /** Gölgelendiriciler hazır mı: derleme sürerken sayfa donmaz. Derlenemezse ya da çok uzarsa false (ham yükle). */
  async ready(): Promise<boolean> {
    this.usable ??= (async () => {
      const gl = this.gl;
      const ext = gl.getExtension('KHR_parallel_shader_compile');
      const end = performance.now() + COMPILE_MS;
      for (const p of [this.p7, this.p4]) {
        while (ext && !gl.isContextLost() && !gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR)) {
          if (performance.now() > end) return false;
          await new Promise((r) => setTimeout(r, 10));
        }
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
          console.warn(`[doku] sıkıştırma kapalı: ${gl.getProgramInfoLog(p) ?? 'bağlanamadı'}`);
          return false;
        }
      }
      return true;
    })();
    return this.usable;
  }

  /**
   * w×h boyutundaki kaynak dokuyu sıkıştırır; kaynağı bırakmaz. `slice` her senkron ekran kartı işini sarar: çağıran
   * kendi çizim durumunu orada geri kurar. Dönen boyut yuvarlanmış kaynak boyutudur (maskede de).
   */
  async encode(
    src: WebGLTexture,
    w: number,
    h: number,
    mask: boolean,
    slice: (work: () => void) => void,
  ): Promise<Packed> {
    const gl = this.gl;
    const W = Math.ceil(w / PAD_W) * PAD_W;
    const H = Math.ceil(h / PAD_H) * PAD_H;
    const k = mask ? 2 : 1; // çıktı küçültmesi
    const cols = W / (mask ? 16 : 4); // hedef pikseli: BC7'de bir blok, maskede iki blok
    const format = mask ? this.f4 : this.f7;
    const program = mask ? this.p4 : this.p7;
    const stripRows = STRIP / (4 * k);
    const buf = new Uint8Array(cols * stripRows * 16);
    let tex: WebGLTexture | null = null;
    let target: WebGLTexture | null = null;
    let fb: WebGLFramebuffer | null = null;
    let pbo: WebGLBuffer | null = null;
    slice(() => {
      tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, format, W / k, H / k);
      for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.LINEAR);
      for (const s of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, s, gl.CLAMP_TO_EDGE);
      target = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, target);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, cols, stripRows);
      fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
    });
    for (let y = 0; y < H; y += STRIP) {
      const rows = Math.min(STRIP, H - y) / (4 * k);
      let sync: WebGLSync | null = null;
      slice(() => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.viewport(0, 0, cols, rows);
        gl.disable(gl.BLEND);
        gl.useProgram(program);
        gl.uniform1i(gl.getUniformLocation(program, 'uSrc'), 0);
        gl.uniform1i(gl.getUniformLocation(program, 'uRow'), y / k);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, src);
        gl.bindVertexArray(this.vao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        pbo = gl.createBuffer();
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
        gl.bufferData(gl.PIXEL_PACK_BUFFER, cols * rows * 16, gl.STREAM_READ);
        gl.readPixels(0, 0, cols, rows, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
      });
      await this.wait(sync);
      slice(() => {
        const bytes = buf.subarray(0, cols * rows * 16);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
        gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, bytes);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        gl.deleteBuffer(pbo);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.compressedTexSubImage2D(gl.TEXTURE_2D, 0, 0, y / k, W / k, rows * 4, format, bytes);
      });
    }
    slice(() => {
      gl.deleteFramebuffer(fb);
      gl.deleteTexture(target);
    });
    if (!tex) throw new Error('doku yok');
    return { tex, w: W, h: H };
  }

  /** Ekran kartı bitene dek bekler; gizli sekmede zamanlayıcılar kısıldığı için beklemeden sürer (okuma kendisi bekler). */
  private async wait(sync: WebGLSync | null): Promise<void> {
    const gl = this.gl;
    if (!sync) return;
    while (typeof document !== 'undefined' && !document.hidden) {
      const s = gl.clientWaitSync(sync, 0, 0);
      if (s !== gl.TIMEOUT_EXPIRED) break;
      await new Promise((r) => setTimeout(r, 1));
    }
    gl.deleteSync(sync);
  }
}
