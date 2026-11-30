import type { Motion } from './motion';

/** Dövüş katmanının veri tipleri. Tüm sayılar tam sayı; konum ve hızlar sabit noktalı (1 taban pikseli = 256). */

/** Kutu: taban pikseli, dövüşçünün ayak ortasına göre, sağa bakarken; y yukarı doğru negatif. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Vuruşun nasıl bloklanacağı: orta (ayakta ya da çömelik), alçak (yalnız çömelik), havadan/üstten (yalnız ayakta). */
export type Guard = 'mid' | 'low' | 'over';

/** Vuruşun sınıfı: iptal merdiveninin varsayılanları buna göredir. */
export type AttackKind = 'light' | 'heavy' | 'special' | 'super';

/** İptal izinleri (temastan sonra, iptal penceresinde): sınıfın varsayılanından sapmalar. */
export interface CancelRights {
  /** hafif normale (zincir) */
  readonly chain?: boolean;
  /** ağır normale */
  readonly heavy?: boolean;
  /** özel harekete */
  readonly special?: boolean;
}

/** Mermi: saldırının `spawn` karesinde doğar, sabit hızla ilerler. */
export interface ProjectileDef {
  readonly spawn: number;
  /** doğduğu yer, dövüşçünün ayak ortasına göre (taban pikseli, ileri +, yukarı −) */
  readonly x: number;
  readonly y: number;
  /** hız (birim / kare, ileri) */
  readonly vx: number;
  /** ömür (kare) */
  readonly life: number;
  /** vuruş kutusu, merminin merkezine göre (taban pikseli, ileri bakarken) */
  readonly box: Box;
}

export interface AttackDef {
  readonly name: string;
  readonly startup: number;
  readonly active: number;
  /** Yerde: aktif karelerden sonraki toparlanma. Havada kullanılmaz (yere inince biter). */
  readonly recovery: number;
  readonly damage: number;
  readonly hitstun: number;
  readonly blockstun: number;
  /** Temas anında iki dövüşçünün donduğu kare sayısı. */
  readonly hitstop: number;
  /** Savunanın geri itilme mesafesi, taban pikseli. */
  readonly push: number;
  readonly guard: Guard;
  /** Vuruş kutusu; yalnız mermi atan saldırıda yok. */
  readonly box: Box | null;
  readonly kind: AttackKind;
  /** iptal izinlerinde varsayılandan sapmalar */
  readonly cancels?: CancelRights;
  /** İsabet edince yere düşürür. */
  readonly knockdown?: boolean;
  /** bu karelerde ileri kayar (birim / kare); temas edince durur */
  readonly move?: { readonly from: number; readonly to: number; readonly vx: number };
  /** bu karelerde (dahil) vurulamaz */
  readonly invuln?: { readonly from: number; readonly to: number };
  /** isabette rakibi havaya kaldırır (vurulabilir havada kalır, inince düşer); hızlar birim / kare */
  readonly launch?: { readonly vx: number; readonly vy: number };
  /** havadaki (kaldırılmış) rakibe vurunca harcanan hava puanı (varsayılan 1) */
  readonly juggle?: number;
  /** blokta verdiği hasar */
  readonly chip?: number;
  readonly projectile?: ProjectileDef;
}

/** Özel hareket: komut + tuş(lar) → saldırı. Listede önce gelen öncelikli. */
export interface SpecialDef {
  readonly name: string;
  readonly motion: Motion;
  /** kabul edilen tuşlar (maske) */
  readonly buttons: number;
  readonly attack: number;
}

/** İmza kombo (hedef kombo): ilk adım normal yoldan başlar; sonraki adımlar temastan sonra o tuşla bağlanır. */
export interface TargetCombo {
  readonly name: string;
  readonly seq: readonly { readonly button: number; readonly attack: number }[];
}

/** Kombo listesindeki bir girdi: tutulan yön (göreli), komut ve tuş. */
export interface ComboInput {
  readonly dir?: number;
  readonly motion?: Motion;
  readonly button: number;
}

/** Hareket listesi ve kombo doğrulayıcı için: tuş dizisi ve beklenen vuruş sayısı. */
export interface ComboSpec {
  readonly name: string;
  readonly hits: number;
  readonly steps: readonly ComboInput[];
  /** başlangıç mesafesi (taban pikseli), varsayılan 70 */
  readonly range?: number;
}

/** Ayakta, çömelik, havada; her biri [A, B, C, D] = [Hafif Yumruk, Hafif Tekme, Ağır Yumruk, Ağır Tekme]. */
export interface NormalTable {
  readonly st: readonly [number, number, number, number];
  readonly cr: readonly [number, number, number, number];
  readonly air: readonly [number, number, number, number];
}

export interface FighterDef {
  readonly id: string;
  readonly name: string;
  readonly health: number;
  /** Hızlar sabit noktalı (birim / kare). */
  readonly walkF: number;
  readonly walkB: number;
  readonly run: number;
  readonly backdash: { readonly frames: number; readonly vx: number; readonly decel: number; readonly invuln: number };
  readonly jump: {
    readonly prejump: number;
    readonly vy: number;
    readonly hopVy: number;
    readonly vxF: number;
    readonly vxB: number;
    readonly gravity: number;
    readonly land: number;
  };
  readonly standHurt: Box;
  readonly crouchHurt: Box;
  readonly airHurt: Box;
  /** İtme kutusunun yarı genişliği, taban pikseli. */
  readonly pushHalf: number;
  readonly attacks: readonly AttackDef[];
  readonly normals: NormalTable;
  readonly specials: readonly SpecialDef[];
  readonly targetCombos: readonly TargetCombo[];
  /** imza kombolar ve önerilen rotalar (doğrulayıcı kanıtlar, hareket listesi gösterir) */
  readonly combos: readonly ComboSpec[];
}

/** Dövüşçü durumları (özete girer; sıra değişirse altın özet değişir). */
export const ST = {
  IDLE: 0,
  WALK_F: 1,
  WALK_B: 2,
  CROUCH: 3,
  PREJUMP: 4,
  AIR: 5,
  LANDING: 6,
  RUN: 7,
  BACKDASH: 8,
  ATTACK: 9,
  AIR_ATTACK: 10,
  BLOCK_ST: 11,
  BLOCK_CR: 12,
  HIT_ST: 13,
  HIT_CR: 14,
  HIT_AIR: 15,
  KNOCKDOWN: 16,
  WAKEUP: 17,
  KO: 18,
  WIN: 19,
} as const;

export interface Fighter {
  readonly x: number;
  /** Ayak yüksekliği; yerde FLOOR. */
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly facing: 1 | -1;
  readonly hp: number;
  readonly state: number;
  /** Bu durumda geçen kare (girişte 0). */
  readonly stateFrame: number;
  /** Saldırı tablosundaki sıra; yoksa -1. */
  readonly attack: number;
  /** Bu saldırının teması: 0 yok, 1 isabet, 2 blok. */
  readonly contact: number;
  /** Sersemletme, blok, yerde yatma, kalkma ve iniş için geri sayım. */
  readonly stun: number;
  /** Geri itilme hızı (birim / kare, işaretli) ve kalan kare. */
  readonly pushV: number;
  readonly pushFrames: number;
  /** Savunan olarak art arda yediği vuruş ve toplam hasar. */
  readonly combo: number;
  readonly comboDamage: number;
  readonly invuln: number;
  /** Havadayken: 1 = kısa zıplama, 2 = hava vuruşu kullanıldı (bit). */
  readonly air: number;
  /** Son ileri ve geri dokunuşun karesi (çift dokunuş için). */
  readonly fwdTap: number;
  readonly backTap: number;
  /** Vuruş donması sırasında basılan tuşlar; donma bitince işlenir. */
  readonly buffered: number;
  /** Önceki karenin temizlenmiş girdisi. */
  readonly prev: number;
  /** Havada vurulunca yere inişte düşecek mi (1). */
  readonly knock: number;
  /** Yön geçmişi (komut ayırıcı): `oyun saati * 16 + numpad yön`, en çok 8 kayıt. */
  readonly hist: readonly number[];
  /** İmza kombo ilerlemesi: her kombo için 4 bit (0 yok, k = ilk k adımı yapıldı). */
  readonly tc: number;
  /** Savunan olarak: kombonun ilk isabetinden beri geçen kare (sersemletme kısalması için). */
  readonly comboT: number;
  /** Kaldırılmış havadayken harcanan hava puanı; -1: havada vurulamaz. */
  readonly jug: number;
  /** Antrenman bilgisi: son temastaki avantaj (saldıran olarak, kare; NO_ADV yok) ve karesi. */
  readonly adv: number;
  readonly advAt: number;
  /** Antrenman bilgisi: savunan olarak kaçılabilir boşluk (kare; 0 gerçek kombo) ve karesi. */
  readonly gap: number;
  readonly gapAt: number;
  /** Savunan olarak son kez sersem ya da blokta olduğu oyun saati (-1 hiç). */
  readonly heldAt: number;
}

/** Ekrandaki mermi (sahibinin saldırı verisiyle vurur). */
export interface Shot {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly life: number;
  readonly attack: number;
}

export interface FightOptions {
  readonly seed: number;
  /** Maçı kazanmak için gereken raunt (varsayılan 2). */
  readonly roundsToWin?: number;
  /** Raunt süresi, saniye (varsayılan 99). */
  readonly timerSeconds?: number;
  /** Raunt girişi ("RAUNT 1 · DÖVÜŞ!") oynansın mı (varsayılan evet; testler kapatabilir). */
  readonly intro?: boolean;
  /** Antrenman: süre bitmez, can kombo bitince dolar, nakavt yok. */
  readonly training?: boolean;
  /** Dövüşçü seçimi (kadro sırası); varsayılan iki kukla. */
  readonly chars?: readonly [number, number];
}

export interface FightState {
  readonly frame: number;
  /** Oyun saati: vuruş donmasında ilerlemez (komut zamanlaması). */
  readonly clock: number;
  /** Her oyuncunun ekrandaki mermisi (en çok bir). */
  readonly shots: readonly [Shot | null, Shot | null];
  readonly rng: number;
  readonly chars: readonly [number, number];
  readonly fighters: readonly [Fighter, Fighter];
  /** Kalan vuruş donması; sıfırdan büyükken hiçbir şey hareket etmez. */
  readonly hitstop: number;
  /** Son temasın kıvılcımı: konum (birim), kare ve tür (0 yok, 1 isabet, 2 blok). */
  readonly sparkX: number;
  readonly sparkY: number;
  readonly sparkFrame: number;
  readonly sparkKind: number;
  readonly phase: number;
  readonly phaseFrame: number;
  readonly round: number;
  /** Kalan süre, kare. */
  readonly timer: number;
  readonly wins: readonly [number, number];
  /** Son raunt: 0 yok, 1 Oyuncu 1, 2 Oyuncu 2, 3 berabere; sebep 0 nakavt, 1 süre. */
  readonly roundResult: number;
  readonly roundReason: number;
  /** Maç: -1 sürüyor, 0 Oyuncu 1, 1 Oyuncu 2, 2 berabere. */
  readonly winner: number;
  readonly roundsToWin: number;
  readonly timerFrames: number;
  readonly training: number;
}

/** Raunt akışı evreleri. */
export const PHASE = { INTRO: 0, FIGHT: 1, ROUND_END: 2, MATCH_END: 3 } as const;
