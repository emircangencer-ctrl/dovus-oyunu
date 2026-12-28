import type { Gpu, Surface } from './gpu';
import type { Zone } from './hayalet';
import type { RawKey } from './kes';

/**
 * Yeşil fonu ekran kartında ayıklar (`tools/sprite-hatti/video/{key,extract2}.py`). Her karede fonun kendisi tahmin
 * edilir: kesin yeşil piksellerin geniş ortalaması. Ön plan = yeşil olmayan ya da o fondan belirgin farklı olan.
 * Zeminde gölge yalnız koyulaşma olduğu için orada parlaklık değil renk farkına bakılır.
 */

const GREEN = `
float green(vec3 c) { return (c.g - max(c.r, c.b)) / (c.g + 0.04); }`;

/** kesin yeşil mi (0/1); eşik videonun kendi yeşilinden */
const FS_SURE = `uniform sampler2D uSrc; uniform float uSure;${GREEN}
void main() { o = vec4(green(texture(uSrc, uv).rgb) > uSure ? 1.0 : 0.0); }`;
const FS_COPY = 'uniform sampler2D uSrc; void main() { o = vec4(texture(uSrc, uv).rgb, 1.0); }';
const FS_GREEN = `uniform sampler2D uSrc;${GREEN}
void main() { o = vec4(clamp(green(texture(uSrc, uv).rgb), 0.0, 1.0)); }`;
/** 7'lik aşındırma, tek yön */
const FS_ERODE = `uniform sampler2D uSrc; uniform vec2 uStep;
void main() { float m = 1.0; for (int i = -3; i <= 3; i++) m = min(m, texture(uSrc, uv + uStep * float(i)).r); o = vec4(m); }`;
/** renk × kesinlik */
const FS_SEED = `uniform sampler2D uSrc, uSure;
void main() { float m = texture(uSure, uv).r; o = vec4(texture(uSrc, uv).rgb * m, m); }`;
/** 4×4 ortalama (dört doğrusal örnek) */
const FS_DOWN = `uniform sampler2D uSrc; uniform vec2 uPx;
void main() { o = 0.25 * (texture(uSrc, uv - uPx) + texture(uSrc, uv + uPx) + texture(uSrc, uv + vec2(uPx.x, -uPx.y)) + texture(uSrc, uv + vec2(-uPx.x, uPx.y))); }`;
/** Gauss, tek yön; sigma 11.25 */
const FS_BLUR = `uniform sampler2D uSrc; uniform vec2 uStep;
void main() {
  vec4 s = vec4(0.0); float n = 0.0;
  for (int i = -28; i <= 28; i++) { float w = exp(-float(i * i) / 253.125); s += texture(uSrc, uv + uStep * float(i)) * w; n += w; }
  o = s / n;
}`;
/** yakın ortalama, yetmediği yerde (karakterin arkası) geniş ortalama */
const FS_BG = `uniform sampler2D uNear, uFar;
void main() {
  vec4 a = texture(uNear, uv), b = texture(uFar, uv);
  o = vec4(mix(b.rgb / max(b.a, 1e-4), a.rgb / max(a.a, 1e-4), clamp(a.a * 4.0, 0.0, 1.0)), 1.0);
}`;
/**
 * ham anahtar: r alfa, g ten, b fonumsu, a katılık. `uZone` (hayalet figürün tarafı): içinden yeşil geçen yarı saydam
 * figür de fondur; yalnız belirgin sıcak/soğuk renk (ten, kumaş), koyu ve beyaz yüzeyler dövüşçüdür.
 */
const FS_KEY = `uniform sampler2D uSrc, uBg, uStain; uniform float uFloor, uGreen; uniform vec2 uZone;${GREEN}
void main() {
  vec3 f = texture(uSrc, uv).rgb;
  vec3 bg = texture(uBg, uv).rgb;
  float gr = green(f);
  float a = 1.0 - ease(0.05, 0.18, gr);
  // fon kadar yeşil olan, gölgede biraz koyulaşsa da fondur (kol ile yüz arasındaki cep); parlak siyah kumaş da yeşili
  // yansıtır ama çok daha koyudur
  float shade = ease(0.7 * uGreen, 0.9 * uGreen, gr) * ease(0.5, 0.65, f.g / (bg.g + 1e-3));
  if (uv.y < uFloor) a = max(a, ease(0.09, 0.20, distance(f, bg)) * (1.0 - shade));
  else {
    vec3 cf = f / (f.r + f.g + f.b + 1e-3), cb = bg / (bg.r + bg.g + bg.b + 1e-3);
    a = max(a, ease(0.10, 0.22, distance(cf, cb) * 3.0) * (1.0 - ease(0.02, 0.12, gr)));
  }
  float hi = max(f.r, max(f.g, f.b)), lo = min(f.r, min(f.g, f.b));
  float strict = max(1.0 - ease(-0.32, -0.20, gr), (1.0 - ease(0.04, 0.12, gr)) * max(1.0 - ease(0.22, 0.30, hi), ease(0.60, 0.70, lo)));
  float zone = ease(uZone.x - 0.004, uZone.x + 0.004, uv.x) * (1.0 - ease(uZone.y - 0.004, uZone.y + 0.004, uv.x));
  a = mix(a, min(a, strict), zone);
  // ten: sıcaklık parlaklığa göre ölçülür (loş ışıkta da ten, sarı ışıklı zemin değil)
  float skin = ease(0.08, 0.20, (f.r - f.g) / (f.r + 0.04)) * ease(0.06, 0.14, f.r);
  // sabit zemin lekesi (zemin.ts): rengi plakadakiyle aynıysa fon
  vec4 st = texture(uStain, uv);
  a *= 1.0 - st.a * (1.0 - ease(0.06, 0.14, distance(f, st.rgb))) * (1.0 - skin);
  float teal = ease(0.02, 0.07, f.g - f.r) * ease(0.01, 0.05, f.b - f.r) * ease(0.10, 0.15, f.g + f.b);
  o = vec4(a, skin, teal, 1.0 - ease(0.05, 0.45, gr));
}`;
/** iyi aydınlatılmış yeşil fonda kesin yeşil eşiği */
const SURE = 0.28;
/** hayalet yok: bölge videonun dışında */
const NO_ZONE: Zone = [2, 3];

export class Keyer {
  readonly frame: WebGLTexture;
  private readonly sure: Surface[];
  private readonly seed: Surface;
  private readonly near: Surface[];
  private readonly far: Surface[];
  private readonly bg: Surface;
  private readonly out: Surface;
  private readonly small: Surface;
  private zone: Zone = NO_ZONE;
  private sureAt = SURE;
  private level = 0.4;
  private readonly stain: WebGLTexture;

  constructor(
    private readonly gpu: Gpu,
    readonly w: number,
    readonly h: number,
  ) {
    const [q, r] = [Math.ceil(w / 4), Math.ceil(h / 4)];
    this.frame = gpu.texture();
    this.sure = [gpu.surface(w, h, 'r8'), gpu.surface(w, h, 'r8')];
    this.seed = gpu.surface(w, h, 'rgba8');
    this.near = [gpu.surface(q, r, 'rgba16f'), gpu.surface(q, r, 'rgba16f'), gpu.surface(q, r, 'rgba16f')];
    const [q2, r2] = [Math.ceil(q / 4), Math.ceil(r / 4)];
    this.far = [gpu.surface(q2, r2, 'rgba16f'), gpu.surface(q2, r2, 'rgba16f')];
    this.bg = gpu.surface(q, r, 'rgba8');
    this.out = gpu.surface(w, h, 'rgba8');
    this.small = gpu.surface(q, r, 'rgba8');
    this.stain = gpu.texture();
    this.setStains(null);
  }

  /** Çeyrek boy RGBA zemin lekesi plakası (`zemin.ts`). */
  setStains(p: Uint8Array | null): void {
    this.gpu.uploadBytes(this.stain, p ? this.small.w : 1, p ? this.small.h : 1, p ?? new Uint8Array(4), 4);
  }

  /** Karenin kendisi, çeyrek boy RGBA. */
  thumb(): Uint8Array<ArrayBuffer> {
    this.gpu.pass(FS_COPY, this.small, { uSrc: this.frame });
    return this.gpu.read(this.small);
  }

  /** Hayalet figürün tarafı; kenara dayanan uç videonun dışına taşar. */
  setGhost(z: Zone | null): void {
    this.zone = z ? [z[0] <= 0 ? -1 : z[0], z[1] >= 1 ? 2 : z[1]] : NO_ZONE;
  }

  /** Kareye bakıp fonun yeşilliğini ölçer (0..1): karenin yarısından çoğu fondur. */
  greenLevel(src: TexImageSource): number {
    this.gpu.upload(this.frame, src);
    this.gpu.pass(FS_GREEN, this.small, { uSrc: this.frame });
    const px = this.gpu.read(this.small);
    const count = new Uint32Array(256);
    for (let i = 0; i < px.length; i += 4) count[px[i] as number] = (count[px[i] as number] as number) + 1;
    let left = (px.length / 4) * 0.65;
    let v = 0;
    while (v < 255 && left > (count[v] as number)) left -= count[v++] as number;
    return v / 255;
  }

  /** Karanlık fonda eşik düşer (yoksa fon hiç tanınmaz); parlak fonda sabit kalır. */
  setGreen(level: number): void {
    this.level = level;
    this.sureAt = Math.max(0.12, Math.min(SURE, level * 0.7));
  }

  /** Kareyi yükler ve fonunu tahmin eder; sonucu `background()` ve `key()` kullanır. Kare dokusu bir sonraki `load`'a dek durur. */
  load(src: TexImageSource): void {
    const { gpu, w, h, sure, seed, near, far } = this;
    gpu.upload(this.frame, src);
    const [s0, s1] = sure as [Surface, Surface];
    const [n0, n1, n2] = near as [Surface, Surface, Surface];
    const [f0, f1] = far as [Surface, Surface];
    gpu.pass(FS_SURE, s0, { uSrc: this.frame, uSure: this.sureAt });
    gpu.pass(FS_ERODE, s1, { uSrc: s0.tex, uStep: [1 / w, 0] });
    gpu.pass(FS_ERODE, s0, { uSrc: s1.tex, uStep: [0, 1 / h] });
    gpu.pass(FS_SEED, seed, { uSrc: this.frame, uSure: s0.tex });
    gpu.pass(FS_DOWN, n0, { uSrc: seed.tex, uPx: [1 / w, 1 / h] });
    gpu.pass(FS_DOWN, f0, { uSrc: n0.tex, uPx: [1 / n0.w, 1 / n0.h] });
    // iki piksel adımla: geniş ortalama videonun her yerinden fona ulaşır
    gpu.pass(FS_BLUR, f1, { uSrc: f0.tex, uStep: [2 / f0.w, 0] });
    gpu.pass(FS_BLUR, f0, { uSrc: f1.tex, uStep: [0, 2 / f0.h] });
    gpu.pass(FS_BLUR, n1, { uSrc: n0.tex, uStep: [1 / n0.w, 0] });
    gpu.pass(FS_BLUR, n2, { uSrc: n1.tex, uStep: [0, 1 / n0.h] });
    gpu.pass(FS_BG, this.bg, { uNear: n2.tex, uFar: f0.tex });
  }

  /** Tahmin edilen fon, çeyrek çözünürlükte RGBA. */
  background(): { w: number; h: number; px: Uint8Array } {
    return { w: this.bg.w, h: this.bg.h, px: this.gpu.read(this.bg) };
  }

  /** floorY: zeminin başladığı satır (video pikseli); `small`: çeyrek çözünürlük (hızlı çözümleme). */
  key(floorY: number, small = false): RawKey {
    const to = small ? this.small : this.out;
    this.gpu.pass(FS_KEY, to, {
      uSrc: this.frame,
      uBg: this.bg.tex,
      uStain: this.stain,
      uFloor: floorY / this.h,
      uGreen: this.level,
      uZone: this.zone,
    });
    return { w: to.w, h: to.h, px: this.gpu.read(to) };
  }
}

/** Zeminin başladığı satır: fonun alt üçte birinde parlaklığın satırdan satıra en çok sıçradığı yer. */
export function floorRow(bgs: readonly { w: number; h: number; px: Uint8Array }[], videoH: number): number {
  const first = bgs[0];
  if (!first) return videoH;
  const { w, h } = first;
  const lum = new Float64Array(h);
  for (const b of bgs)
    for (let y = 0; y < h; y++)
      for (let i = y * w * 4; i < (y + 1) * w * 4; i += 4)
        lum[y] = (lum[y] as number) + (b.px[i] as number) + (b.px[i + 1] as number) + (b.px[i + 2] as number);
  const from = Math.floor(h * 0.65);
  let best = from;
  for (let y = from; y + 1 < h; y++)
    if ((lum[y + 1] as number) - (lum[y] as number) > (lum[best + 1] as number) - (lum[best] as number)) best = y;
  return Math.round(((best + 0.5) * videoH) / h) - Math.round(videoH / 192);
}
