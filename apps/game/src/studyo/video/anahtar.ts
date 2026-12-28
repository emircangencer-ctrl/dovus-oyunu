import { blur3 } from './bolge';
import type { Gpu, Surface } from './gpu';
import type { RawKey } from './kes';

/**
 * Yeşil fonu ekran kartında ayıklar (`tools/sprite-hatti/video/{key,extract2}.py`). Her karede fonun kendisi tahmin
 * edilir: kesin yeşil piksellerin geniş ortalaması. Ön plan = yeşil olmayan ya da o fondan belirgin farklı olan.
 * Zeminde gölge yalnız koyulaşma olduğu için orada parlaklık değil renk farkına bakılır.
 */

const GREEN = `
float green(vec3 c) { return (c.g - max(c.r, c.b)) / (c.g + 0.04); }`;

/** kesin yeşil mi (0/1) */
const FS_SURE = `uniform sampler2D uSrc;${GREEN}
void main() { o = vec4(green(texture(uSrc, uv).rgb) > 0.28 ? 1.0 : 0.0); }`;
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
/** ham anahtar: r alfa, g ten, b fonumsu, a katılık */
const FS_KEY = `uniform sampler2D uSrc, uBg, uPlate, uGhost; uniform float uFloor;${GREEN}
void main() {
  vec3 f = texture(uSrc, uv).rgb;
  float gw = texture(uGhost, uv).r;
  vec3 bg = mix(texture(uBg, uv).rgb, texture(uPlate, uv).rgb, gw);
  float gr = green(f);
  float a1 = (1.0 - ease(0.05, 0.18, gr)) * (1.0 - gw);
  float a2;
  if (uv.y < uFloor) a2 = ease(0.09, 0.20, distance(f, bg));
  else {
    vec3 cf = f / (f.r + f.g + f.b + 1e-3), cb = bg / (bg.r + bg.g + bg.b + 1e-3);
    a2 = ease(0.10, 0.22, distance(cf, cb) * 3.0) * (1.0 - ease(0.02, 0.12, gr));
  }
  float skin = ease(0.0, 0.05, f.r - f.g) * ease(0.12, 0.22, f.r);
  float teal = ease(0.02, 0.07, f.g - f.r) * ease(0.01, 0.05, f.b - f.r) * ease(0.10, 0.15, f.g + f.b);
  o = vec4(max(a1, a2), skin, teal, 1.0 - ease(0.05, 0.45, gr));
}`;

/** Sabit yarı saydam figür (`hayalet.ts`): tam boy RGBA plaka ve çeyrek boy bölge maskesi. */
export type Ghost = { plate: Uint8Array; mask: Uint8Array };

export class Keyer {
  readonly frame: WebGLTexture;
  private readonly sure: Surface[];
  private readonly seed: Surface;
  private readonly near: Surface[];
  private readonly far: Surface[];
  private readonly bg: Surface;
  private readonly out: Surface;
  private readonly small: Surface;
  private readonly plate: WebGLTexture;
  private readonly ghost: WebGLTexture;
  private hasGhost = false;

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
    this.plate = gpu.texture();
    this.ghost = gpu.texture();
    gpu.uploadBytes(this.plate, 1, 1, new Uint8Array(4), 4);
    gpu.uploadBytes(this.ghost, 1, 1, new Uint8Array(1), 1);
  }

  /** `mask`: çeyrek çözünürlükte bölge (0/1); kenarı doğrusal süzgeçle yumuşar. */
  setGhost(g: Ghost | null): void {
    if (!g && !this.hasGhost) return;
    this.hasGhost = !!g;
    this.gpu.uploadBytes(this.plate, g ? this.w : 1, g ? this.h : 1, g?.plate ?? new Uint8Array(4), 4);
    const weight = g
      ? blur3(
          g.mask.map((v) => v * 255),
          this.bg.w,
          this.bg.h,
        )
      : new Uint8Array(1);
    this.gpu.uploadBytes(this.ghost, g ? this.bg.w : 1, g ? this.bg.h : 1, weight, 1);
  }

  /** Kareyi yükler ve fonunu tahmin eder; sonucu `background()` ve `key()` kullanır. Kare dokusu bir sonraki `load`'a dek durur. */
  load(src: TexImageSource): void {
    const { gpu, w, h, sure, seed, near, far } = this;
    gpu.upload(this.frame, src);
    const [s0, s1] = sure as [Surface, Surface];
    const [n0, n1, n2] = near as [Surface, Surface, Surface];
    const [f0, f1] = far as [Surface, Surface];
    gpu.pass(FS_SURE, s0, { uSrc: this.frame });
    gpu.pass(FS_ERODE, s1, { uSrc: s0.tex, uStep: [1 / w, 0] });
    gpu.pass(FS_ERODE, s0, { uSrc: s1.tex, uStep: [0, 1 / h] });
    gpu.pass(FS_SEED, seed, { uSrc: this.frame, uSure: s0.tex });
    gpu.pass(FS_DOWN, n0, { uSrc: seed.tex, uPx: [1 / w, 1 / h] });
    gpu.pass(FS_DOWN, f0, { uSrc: n0.tex, uPx: [1 / n0.w, 1 / n0.h] });
    gpu.pass(FS_BLUR, f1, { uSrc: f0.tex, uStep: [1 / f0.w, 0] });
    gpu.pass(FS_BLUR, f0, { uSrc: f1.tex, uStep: [0, 1 / f0.h] });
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
      uPlate: this.plate,
      uGhost: this.ghost,
      uFloor: floorY / this.h,
    });
    return { w: to.w, h: to.h, px: this.gpu.read(to) };
  }

  /** Karenin kendisi (RGBA, tam boy); hayalet plakası için. */
  pixels(): Uint8Array<ArrayBuffer> {
    this.gpu.pass('uniform sampler2D uSrc; void main() { o = vec4(texture(uSrc, uv).rgb, 1.0); }', this.out, {
      uSrc: this.frame,
    });
    return this.gpu.read(this.out);
  }
}

/** Zeminin başladığı satır: fonun alt yarısında parlaklığın satırdan satıra en çok sıçradığı yer. */
export function floorRow(bgs: readonly { w: number; h: number; px: Uint8Array }[], videoH: number): number {
  const first = bgs[0];
  if (!first) return videoH;
  const { w, h } = first;
  const lum = new Float64Array(h);
  for (const b of bgs)
    for (let y = 0; y < h; y++)
      for (let i = y * w * 4; i < (y + 1) * w * 4; i += 4)
        lum[y] = (lum[y] as number) + (b.px[i] as number) + (b.px[i + 1] as number) + (b.px[i + 2] as number);
  let best = h >> 1;
  for (let y = h >> 1; y + 1 < h; y++)
    if ((lum[y + 1] as number) - (lum[y] as number) > (lum[best + 1] as number) - (lum[best] as number)) best = y;
  return Math.round(((best + 0.5) * videoH) / h) - Math.round(videoH / 192);
}
