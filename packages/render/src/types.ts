/** Çizici arayüzü: iki arka uç (WebGL2 ve Canvas 2D yedek) aynı çağrıları alır. Koordinatlar arka tampon pikseli. */

export type Rgb = readonly [number, number, number];

/** Ekran kartına (ya da yedekte belleğe) yüklenmiş görüntü. İçeriği arka uca özgüdür. */
export interface Tex {
  readonly w: number;
  readonly h: number;
}

/** Ara hedef: önce küçük dokuya çizilir, sonra büyütülerek basılır (piksel kipi). */
export interface Target {
  readonly tex: Tex;
  readonly size: number;
}

export interface TextureOpts {
  /** büyütürken keskin pikseller (en yakın komşu) */
  readonly nearest?: boolean;
  /** tek kanallı maske (1 bayt/piksel); yedek çizici yok sayar */
  readonly red?: boolean;
}

export interface QuadOpts {
  /** yatay aynala (hedef kutusu içinde) */
  readonly flip?: boolean;
  /** saydamlık 0..1 */
  readonly alpha?: number;
  /** toplamsal (ışık) karışım */
  readonly add?: boolean;
  /** kıspet maskesi (kaynakla aynı yerleşimde) ve boya rengi; yedek çizici boyamaz */
  readonly mask?: Tex | null;
  readonly tint?: Rgb | null;
  /** piksel art: doğrusal süzgeçli dokuyu her ölçekte keskin piksellerle çiz (boyamayla birlikte kullanılmaz) */
  readonly pixel?: boolean;
}

export interface SpriteOpts {
  /** dönüş (radyan, merkez etrafında) */
  readonly rot?: number;
  readonly alpha?: number;
  readonly flip?: boolean;
  /** renk çarpanı 0..1 */
  readonly rgb?: Rgb;
  /** 1: normal örtme, 0: tamamen ışık gibi eklenir */
  readonly cover?: number;
}

export interface RenderStats {
  /** son karedeki çizim çağrısı */
  readonly calls: number;
  /** son karedeki dörtgen */
  readonly quads: number;
  /** açılıştan beri doku yükleme sayısı (karede artmamalı) */
  readonly uploads: number;
  /** ekran kartının son ölçülen kare süresi (ms); ölçülemiyorsa null */
  readonly gpuMs: number | null;
}

export interface SpriteRenderer {
  readonly kind: 'webgl2' | 'canvas2d';
  /** çizimin yapıldığı tuval (yedeğe geçerken yenisiyle değişmiş olabilir) */
  readonly canvas: HTMLCanvasElement;
  readonly stats: RenderStats;
  /** ekran kartının adı; yedek çizicide "Canvas 2D" */
  readonly gpuName: string;
  /** çizim yazılımla mı (ekran kartı yok ya da devre dışı; yedek 2D çizici de sayılır): kalite en alttan başlar */
  readonly software: boolean;
  /** Yeni kare: ekranı siyaha temizle. w×h mantıksal koordinat alanı tuvalin tamamına yayılır. */
  begin(w: number, h: number): void;
  /** Kareyi bitir (bekleyen çizimleri gönder, ölçümü kapat). */
  end(): void;
  texture(src: TexImageSource, opts?: TextureOpts): Tex;
  /** dokular ekran kartında sıkıştırılıyor mu (BC7/BC4; gerçek ekran kartı ve uzantılar gerekir) */
  readonly compressed: boolean;
  /**
   * Büyük sayfaları sıkıştırarak yükler (renk 4, maske 8 kat küçülür); desteklenmiyorsa `texture` gibi.
   * Kaynağı devralır: işi bitince ImageBitmap'i kapatır. Dönen boyut yukarı yuvarlanmış olabilir, kaynak koordinatları
   * değişmez. İşler sırayla yapılır, ana iş parçacığı beklemez.
   */
  compress(src: TexImageSource, opts?: TextureOpts): Promise<Tex>;
  /** Dokuyu bırak (ekran değişince). */
  release(t: Tex): void;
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
    o?: QuadOpts,
  ): void;
  /** Kaynak parçayı merkezi (cx,cy) olacak şekilde w×h boyutunda, döndürerek çiz. */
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
    o?: SpriteOpts,
  ): void;
  image(t: Tex, dx: number, dy: number, o?: QuadOpts): void;
  /** Düz renkli dikdörtgen (r,g,b 0..1). */
  rect(x: number, y: number, w: number, h: number, r: number, g: number, b: number, a?: number, add?: boolean): void;
  target(size: number): Target;
  /** Çizimi ara hedefe (ya da null: ekrana) yönlendir; w×h mantıksal alan hedefin tamamına yayılır. */
  bindTarget(t: Target | null, w: number, h: number, clear: boolean): void;
  flush(): void;
  /** Ekran kartının işi bitirmesini bekle (yalnızca ölçüm). */
  finish(): void;
}

/** '#rrggbb' → [r,g,b] 0..1 */
export function hex(c: string): Rgb {
  const n = Number.parseInt(c.replace('#', '').slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
