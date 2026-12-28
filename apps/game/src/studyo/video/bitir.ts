import type { Gpu, Surface } from './gpu';
import type { Cut } from './kes';
import { kispetMask } from './kispet';

/**
 * Kesilmiş kareyi oyun çizimine çevirir (`build_sprites.py clean`), ekran kartında: oyun boyuna küçültme, kenardaki
 * yeşil yansımayı alma, hafif çizgi film tonu, koyu dış hat. Boya maskesi dış hattan önceki görüntüden çıkar.
 */

/**
 * küçültme: alan ortalaması, ön-çarpımlı; yeşil taşma kenarda sert, içeride hafif alınır. Uzuvların arasında kalmış
 * yeşil cep ve kenardaki fon karışımı nötr koyuya döner: yeşil leke değil gölge gibi görünür.
 */
const FS_SCALE = `uniform sampler2D uSrc, uAlpha; uniform vec2 uSize, uAt, uCut; uniform float uK, uFlip, uGreen; uniform vec3 uShade;
vec4 texel(vec2 p) {
  vec2 q = p - uAt;
  if (q.x < 0.0 || q.y < 0.0 || q.x >= uCut.x || q.y >= uCut.y) return vec4(0.0);
  float a = texelFetch(uAlpha, ivec2(q), 0).r;
  if (a == 0.0) return vec4(0.0);
  vec2 lim = uCut - 1.0;
  float core = min(min(texelFetch(uAlpha, ivec2(clamp(q + vec2(3, 0), vec2(0), lim)), 0).r, texelFetch(uAlpha, ivec2(clamp(q - vec2(3, 0), vec2(0), lim)), 0).r),
                   min(texelFetch(uAlpha, ivec2(clamp(q + vec2(0, 3), vec2(0), lim)), 0).r, texelFetch(uAlpha, ivec2(clamp(q - vec2(0, 3), vec2(0), lim)), 0).r));
  vec3 c = texture(uSrc, (p + 0.5) / uSize).rgb;
  float gr = (c.g - max(c.r, c.b)) / (c.g + 0.04);
  c = mix(c, uShade, ease(0.45 * uGreen, 0.85 * uGreen, gr));
  c.g = min(c.g, max(c.r, c.b) + 0.015 * step(0.99, core));
  return vec4(c * a, a);
}
uniform vec2 uOrg; uniform float uOutW;
void main() {
  vec2 d = gl_FragCoord.xy;
  if (uFlip > 0.5) d.x = uOutW - d.x;
  vec2 lo = uOrg + (d - 0.5) / uK, hi = uOrg + (d + 0.5) / uK;
  if (uK > 1.0) { lo = uOrg + d / uK - 0.5; hi = lo + 1.0; }
  vec4 s = vec4(0.0); float n = 0.0;
  for (float y = floor(lo.y); y < hi.y; y += 1.0)
    for (float x = floor(lo.x); x < hi.x; x += 1.0) {
      vec2 c = min(vec2(x, y) + 1.0, hi) - max(vec2(x, y), lo);
      float w = max(c.x, 0.0) * max(c.y, 0.0);
      s += texel(vec2(x, y)) * w; n += w;
    }
  o = s / max(n, 1e-5);
}`;
/** çizgi film tonu: parlaklık yarı yarıya altı basamağa, biraz doygunluk ve karşıtlık */
const FS_TONE = `uniform sampler2D uSrc;
void main() {
  vec4 c = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0);
  vec3 rgb = clamp(c.rgb / max(c.a, 1e-4), 0.0, 1.0);
  float v = max(rgb.r, max(rgb.g, rgb.b));
  float nv = v * 0.55 + floor(v * 6.0 + 0.5) / 6.0 * 0.45;
  vec3 hue = v > 0.0 ? rgb / v : vec3(1.0);
  hue = 1.0 - min((1.0 - hue) * 1.08, vec3(1.0));
  o = vec4(clamp((hue * nv - 0.5) * 1.07 + 0.5, 0.0, 1.0), c.a);
}`;
/** dış hat: r yarıçaplı daire, kenarı 3×3 yumuşak */
const FS_LINE = `uniform sampler2D uSrc; uniform float uR; uniform vec3 uLine; uniform vec2 uDim;
float al(ivec2 p) { ivec2 s = ivec2(uDim); if (p.x < 0 || p.y < 0 || p.x >= s.x || p.y >= s.y) return 0.0; return texelFetch(uSrc, p, 0).a; }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(uSrc, p, 0);
  int r = int(uR + 0.5);
  float ring = 0.0;
  if (r > 0 && c.a < 1.0) {
    float d2 = uR * uR + 1.2;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      float hit = 0.0;
      for (int y = -r; y <= r; y++) for (int x = -r; x <= r; x++)
        if (float(x * x + y * y) <= d2 && al(p + ivec2(i + x, j + y)) > 0.5) hit = 1.0;
      ring += hit * float((2 - abs(i)) * (2 - abs(j))) / 16.0;
    }
    ring = clamp(ring - c.a, 0.0, 1.0);
  }
  float a = min(c.a + ring, 1.0);
  o = vec4((c.rgb * c.a + uLine * ring) / max(a, 1e-4), a);
}`;

export type Finished = {
  w: number;
  h: number;
  /** düz (ön-çarpımsız) RGBA */
  rgba: Uint8Array<ArrayBuffer>;
  mask: Uint8Array<ArrayBuffer> | null;
  /** sol üst köşenin videodaki yeri (video pikseli) */
  x: number;
  y: number;
};

export type FinishOpts = {
  /** video pikseli → sprite pikseli */
  scale: number;
  /** dış hat kalınlığı (sprite pikseli) */
  outline: number;
  /** sola bakan video: yatay aynala */
  flip: boolean;
  /** fonun yeşilliği (`Keyer.greenLevel`) */
  green: number;
  /** videonun genişliği (aynalamada yer hesabı için) */
  videoW: number;
};

const LINE = [0.11, 0.05, 0.07];
/** yeşil cebin ve kumaştaki yeşil yansımanın yerine: siyah kumaşla uyuşan nötr koyu */
const SHADE = [0.04, 0.037, 0.045];

export class Finisher {
  private readonly alpha: WebGLTexture;
  private surf: { a: Surface; b: Surface; c: Surface } | null = null;

  constructor(
    private readonly gpu: Gpu,
    private readonly w: number,
    private readonly h: number,
  ) {
    this.alpha = gpu.texture(true);
  }

  /** `frame`: karenin dokusu (Keyer.frame). Aynalıysa dönen yer de aynalanmış videoya göredir. */
  run(frame: WebGLTexture, cut: Cut, o: FinishOpts): Finished {
    const gpu = this.gpu;
    const pad = (o.outline + 2) / o.scale;
    // çıktı ızgarası video pikseline oturur: kareler arasında yarım piksel titreme olmaz
    const x0 = Math.floor((cut.x - pad) * o.scale) / o.scale;
    const y0 = Math.floor((cut.y - pad) * o.scale) / o.scale;
    const w = Math.ceil((cut.x + cut.w + pad - x0) * o.scale);
    const h = Math.ceil((cut.y + cut.h + pad - y0) * o.scale);
    const { a, b, c } = this.surfaces(w, h);
    gpu.uploadBytes(this.alpha, cut.w, cut.h, cut.alpha, 1);
    gpu.pass(
      FS_SCALE,
      a,
      {
        uSrc: frame,
        uAlpha: this.alpha,
        uSize: [this.w, this.h],
        uAt: [cut.x, cut.y],
        uCut: [cut.w, cut.h],
        uK: o.scale,
        uFlip: o.flip ? 1 : 0,
        uGreen: o.green,
        uShade: SHADE,
        uOrg: [x0, y0],
        uOutW: w,
      },
      w,
      h,
    );
    gpu.pass(FS_TONE, b, { uSrc: a.tex }, w, h);
    const tone = gpu.read(b, w, h);
    gpu.pass(FS_LINE, c, { uSrc: b.tex, uR: o.outline, uLine: LINE, uDim: [w, h] }, w, h);
    return {
      w,
      h,
      rgba: gpu.read(c, w, h),
      mask: kispetMask(tone, w, h),
      x: o.flip ? o.videoW - x0 - w / o.scale : x0,
      y: y0,
    };
  }

  private surfaces(w: number, h: number): { a: Surface; b: Surface; c: Surface } {
    if (!this.surf || this.surf.a.w < w || this.surf.a.h < h) {
      const [W, H] = [Math.max(w, this.surf?.a.w ?? 512), Math.max(h, this.surf?.a.h ?? 512)];
      if (this.surf) for (const s of Object.values(this.surf)) this.gpu.drop(s);
      this.surf = {
        a: this.gpu.surface(W, H, 'rgba16f'),
        b: this.gpu.surface(W, H, 'rgba8'),
        c: this.gpu.surface(W, H, 'rgba8'),
      };
    }
    return this.surf;
  }
}
