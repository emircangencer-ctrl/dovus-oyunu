import type { CharPack } from '../../karakter/paket';
import type { MoveRef } from '../model';
import type { ShotKind } from './cekim';
import type { NewMove } from './ekle';

/** Ana sayfa ile video işçisi arasındaki iletiler. */

export type ShotInfo = {
  from: number;
  to: number;
  kind: ShotKind;
  /** önerilen vuruş karesi (uç en uzağa ilk vardığında) */
  active: number;
  thumb: Blob;
};
export type VideoInfo = {
  id: number;
  count: number;
  fps: number;
  shots: ShotInfo[];
  /** ikinci (yarı saydam) figür bulundu ve silindi */
  ghost: boolean;
};

/** Bir çekimin işlenme ayarları. Aynı ayarla yeniden istenen kareler yeniden işlenmez. */
export type ShotRequest = {
  video: number;
  from: number;
  to: number;
  ref: MoveRef;
  /** vuruş karesi (video sırası); null: önerilen */
  active: number | null;
  outline: number;
  /** sola bakan video */
  flip: boolean;
  /** kıspet boya maskesi */
  mask: boolean;
  /** ayakta duruş boyu (sprite pikseli); karakterin bütün hareketlerinde aynı */
  bodyH: number;
};

export type Preview = {
  /** adımların kareleri (sıra: tekil kareler) */
  images: { bitmap: ImageBitmap; x: number; y: number }[];
  /** adımlar: `f` images sırası; dx, dy ayak noktasına göre sprite pikseli */
  steps: { f: number; t: number; dx: number; dy: number }[];
  active: number | null;
  /** kullanılan vuruş karesi (video sırası) */
  hit: number | null;
  loop: number | null;
  /** videodaki kare sayısı → çizimdeki tekil kare */
  taken: number;
  used: number;
  /** boya maskesi bulundu mu */
  masked: boolean;
  /** kadraj kenarına değen kare sayısı (kol ya da ayak kesik olabilir) */
  touching: number;
  /** işlenmemiş kare (vuruş ya da orta) */
  before: Blob;
};

export type Built = { moves: NewMove[]; files: Map<string, Blob> };
export type Progress = { done: number; total: number };

export type Ask =
  | { op: 'ac'; file: Blob }
  | { op: 'isle'; pack: CharPack; req: ShotRequest }
  | { op: 'kur'; pack: CharPack; reqs: ShotRequest[] }
  | { op: 'birak'; video: number };
export type Reply =
  | { seq: number; progress: Progress }
  | { seq: number; done: unknown }
  | { seq: number; error: string }
  | { seq: number; stopped: true };
