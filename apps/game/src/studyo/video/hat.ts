import type { Box } from '@dovus/fight';
import type { CharPack } from '../../karakter/paket';
import type { MoveRef } from '../model';
import { floorRow, Keyer } from './anahtar';
import { type Finished, Finisher } from './bitir';
import { findShots, markRepeats, type Pose, poseOf, type Shot, SIL_H, SIL_W } from './cekim';
import type { NewMove } from './ekle';
import { Gpu } from './gpu';
import { findGhost, type Zone } from './hayalet';
import type { Built, Preview, Progress, ShotInfo, ShotRequest, VideoInfo } from './ileti';
import { type Cut, cut, type RawKey, type SoleKind, soleKind } from './kes';
import { mostlyMasked } from './kispet';
import { openVideo, type VideoSource } from './oku';
import { shelf } from './yerlestir';
import { type MovePlan, planMove, suggestActive } from './zaman';
import { floorStains } from './zemin';

/**
 * Video hattı: aç (çözümle, çekimleri bul) → işle (seçilen çekimin kareleri) → kur (sayfalar ve hareketler).
 * İşçide çalışır; bütün ağır iş burada, ana sayfa donmaz.
 */

const THUMB_W = 280;
const THUMB_H = 192;
/** fon ve hayalet için örneklenen kare sayısı */
const SAMPLES = 15;
/** bellekte tutulan bitmiş kare (yaklaşık 0,9 MB'lık) */
const KEEP = 500;

type Video = {
  src: VideoSource;
  floor: number;
  sole: SoleKind;
  ghost: Zone | null;
  green: number;
  stains: Uint8Array | null;
  poses: Pose[];
  /** duruştaki boy ve ayak tabanı (video pikseli) */
  stand: number;
  ground: number;
};
type Done = Finished & {
  /** en öndeki nokta (video pikseli; aynalıysa aynalanmış) */
  tip: [number, number];
  touch: boolean;
  /** gövde kutusu [x0, y0, x1, y1] (video pikseli): kolların uzantısı hariç */
  body: [number, number, number, number];
};

export class Stopped extends Error {}

export class VideoLine {
  private gpu: Gpu | null = null;
  private keyer: Keyer | null = null;
  private finisher: Finisher | null = null;
  private readonly videos = new Map<number, Video>();
  private readonly cache = new Map<string, Done>();
  private next = 1;
  private run = 0;

  /** Süren işi bırakır: bir sonraki karede `Stopped` fırlatılır. */
  stop(): void {
    this.run++;
  }

  private guard(): () => void {
    const mine = this.run;
    return () => {
      if (mine !== this.run) throw new Stopped('durduruldu');
    };
  }

  private tools(v: { src: VideoSource; ghost: Zone | null; green?: number; stains?: Uint8Array | null }): {
    keyer: Keyer;
    finisher: Finisher;
  } {
    this.gpu ??= new Gpu();
    const { w, h } = v.src;
    if (!this.keyer || !this.finisher || this.keyer.w !== w || this.keyer.h !== h) {
      this.keyer = new Keyer(this.gpu, w, h);
      this.finisher = new Finisher(this.gpu, w, h);
    }
    this.keyer.setGhost(v.ghost);
    this.keyer.setStains(v.stains ?? null);
    if (v.green !== undefined) this.keyer.setGreen(v.green);
    return { keyer: this.keyer, finisher: this.finisher };
  }

  async open(file: Blob, progress: (p: Progress) => void): Promise<VideoInfo> {
    const check = this.guard();
    const src = await openVideo(file);
    try {
      const v = await this.analyse(src, check, progress);
      const id = this.next++;
      const shots = findShots(v.poses, src.h, src.fps);
      if (!shots.length) throw new Error('Videoda dövüşçü bulunamadı: karakter tek başına ve bütün boyuyla görünmeli.');
      const infos = await this.thumbs(v, shots, check);
      this.videos.set(id, v);
      return { id, count: src.count, fps: src.fps, shots: infos, ghost: !!v.ghost };
    } catch (err) {
      src.close();
      throw err;
    }
  }

  private async analyse(src: VideoSource, check: () => void, progress: (p: Progress) => void): Promise<Video> {
    const { keyer } = this.tools({ src, ghost: null });
    const n = Math.min(SAMPLES, src.count);
    const picks = Array.from({ length: n }, (_, i) => Math.floor(((i + 0.5) * src.count) / n));
    const total = src.count + 2 * n;
    let done = 0;
    const tick = (): void => {
      check();
      progress({ done: ++done, total });
    };
    // fonun yeşili: karanlık videoda "kesin yeşil" eşiği düşer
    const levels: number[] = [];
    for await (const { frame } of src.frames(picks.filter((_, i) => i % 5 === 2))) levels.push(keyer.greenLevel(frame));
    const green = Math.min(...levels);
    keyer.setGreen(green);
    // fon ve zemin, sonra (zemin gölgesi karışmasın diye zemin bilinerek) hayalet: aralıklı örnekler
    const bgs: ReturnType<Keyer['background']>[] = [];
    for await (const { frame } of src.frames(picks)) {
      keyer.load(frame);
      bgs.push(keyer.background());
      tick();
    }
    const floor = floorRow(bgs, src.h);
    const small: RawKey[] = [];
    const rgb: Uint8Array[] = [];
    for await (const { frame } of src.frames(picks)) {
      keyer.load(frame);
      small.push(keyer.key(floor, true));
      rgb.push(keyer.thumb());
      tick();
    }
    const clear = small.map((r) => {
      let back = 0;
      for (let i = 0; i < r.px.length; i += 4) if ((r.px[i] as number) < 64) back++;
      return (4 * back) / r.px.length;
    });
    clear.sort((a, b) => a - b);
    if ((clear[clear.length >> 1] ?? 0) < 0.3)
      throw new Error('Yeşil fon bulunamadı: video düz yeşil fonda, sabit kamerayla olmalı.');
    const ghost = findGhost(small);
    keyer.setGhost(ghost);
    // duruş: ilk yarım saniye tam çözünürlükte (boy ve ayak tabanı buradan)
    const start = Array.from({ length: Math.min(5, src.count) }, (_, i) =>
      Math.min(src.count - 1, Math.round((i * src.fps) / 10)),
    );
    const raws: RawKey[] = [];
    for await (const { frame } of src.frames([...new Set(start)])) {
      keyer.load(frame);
      raws.push(keyer.key(floor));
      check();
    }
    const sole = soleKind(raws.slice(0, 3));
    const stance = raws.map((r) => cut(r, { near: null, sole })).filter((c) => c !== null);
    const mid = (v: number[]): number => v.sort((a, b) => a - b)[v.length >> 1] ?? 0;
    // ayak bileği hizasından aşağıda sabit kalan ten dışı lekeler zemindir; ayakkabıda ayırt edilemez, dokunulmaz
    let stains: Uint8Array | null = null;
    const ankle = (mid(stance.map((c) => c.sole)) - 0.2 * mid(stance.map((c) => c.h))) / src.h;
    if (sole === 'ten' && ankle > 0) {
      stains = floorStains(
        small.map((raw, i) => ({ raw, rgb: rgb[i] as Uint8Array })),
        ankle * (small[0]?.h ?? 0),
      );
      keyer.setStains(stains);
    }
    // bütün video: küçük boyda poz
    const poses: Pose[] = [];
    let near: number | null = null;
    const all = Array.from({ length: src.count }, (_, i) => i);
    done = total - src.count;
    for await (const { i, frame } of src.frames(all)) {
      keyer.load(frame);
      const raw = keyer.key(floor, true);
      const k = src.h / raw.h;
      const c = cut(raw, { near: near === null ? null : near / k, sole });
      if (c) near = c.cx * k;
      while (poses.length < i) poses.push(null);
      poses.push(poseOf(c, src.w, src.h, k));
      tick();
    }
    const boxes = poses.filter((p) => p !== null);
    return {
      src,
      floor,
      sole,
      ghost,
      green,
      stains,
      poses: markRepeats(poses, src.h),
      stand: mid(stance.map((c) => c.h)) || mid(boxes.map((p) => p.box[3] - p.box[1])),
      ground: mid(stance.map((c) => c.sole)) || mid(boxes.map((p) => p.sole)),
    };
  }

  /** Çekim kartının resmi: vuruş karesi (hareketsizde ortası), figür ortada. */
  private async thumbs(v: Video, shots: readonly Shot[], check: () => void): Promise<ShotInfo[]> {
    const out: ShotInfo[] = [];
    for (const s of shots) {
      const active = suggestActive(v.poses, s, v.src.h);
      const at = s.kind === 'hareket' ? active : Math.round((s.from + s.to) / 2);
      out.push({ ...s, active, thumb: await this.still(v, at) });
      check();
    }
    return out;
  }

  /** İşlenmemiş kareden, figürü ortalayan kesit. */
  private async still(v: Video, at: number, flip = false, w = THUMB_W, h = THUMB_H): Promise<Blob> {
    const c = new OffscreenCanvas(w, h);
    const g = c.getContext('2d');
    if (!g) throw new Error('2D bağlam yok');
    for await (const { frame } of v.src.frames([at])) {
      const sh = v.src.h;
      const sw = (sh * w) / h;
      const hip = v.poses[at]?.cx ?? v.src.w / 2;
      const x = Math.min(Math.max(0, hip - sw / 2), Math.max(0, v.src.w - sw));
      const k = frame.displayWidth / v.src.w;
      if (flip) g.setTransform(-1, 0, 0, 1, w, 0);
      g.drawImage(frame, x * k, 0, Math.min(sw, v.src.w) * k, sh * k, 0, 0, w, h);
    }
    return c.convertToBlob({ type: 'image/webp', quality: 0.85 });
  }

  private video(id: number): Video {
    const v = this.videos.get(id);
    if (!v) throw new Error('Video kapatılmış: yeniden sürükle.');
    return v;
  }

  private scale(v: Video, r: ShotRequest): number {
    return r.bodyH / Math.max(v.stand, 1);
  }

  private plan(p: CharPack, r: ShotRequest): MovePlan {
    const v = this.video(r.video);
    return planMove(p, r.ref, {
      poses: r.flip ? v.poses.map((q) => flipPose(q, v.src.w)) : v.poses,
      shot: { from: r.from, to: r.to, kind: 'hareket' },
      active: r.active,
      fps: v.src.fps,
      scale: this.scale(v, r),
      sole: v.ground,
    });
  }

  /** Planın karelerini işler (önbellektekiler hariç). */
  private async frames(
    r: ShotRequest,
    plan: MovePlan,
    check: () => void,
    tick: () => void,
  ): Promise<Map<number, Done>> {
    const v = this.video(r.video);
    const scale = this.scale(v, r);
    const key = (f: number): string => `${r.video}/${f}/${r.outline}/${r.flip ? 1 : 0}/${scale.toFixed(4)}`;
    const wanted = [...new Set(plan.frames)].sort((a, b) => a - b);
    const out = new Map<number, Done>();
    const todo: number[] = [];
    for (const f of wanted) {
      const hit = this.cache.get(key(f));
      if (hit) {
        // son kullanılan sona: bellek dolunca en eskiler atılır
        this.cache.delete(key(f));
        this.cache.set(key(f), hit);
        out.set(f, hit);
        tick();
      } else todo.push(f);
    }
    if (todo.length) {
      const { keyer, finisher } = this.tools(v);
      for await (const { i, frame } of v.src.frames(todo)) {
        keyer.load(frame);
        const c = cut(keyer.key(v.floor), { near: v.poses[i]?.cx ?? null, sole: v.sole });
        if (c) {
          const f = finisher.run(keyer.frame, c, {
            scale,
            outline: r.outline,
            flip: r.flip,
            green: v.green,
            videoW: v.src.w,
          });
          const d: Done = { ...f, tip: tipOf(c, r.flip, v.src.w), touch: c.touch, body: bodyOf(c, r.flip, v.src.w) };
          out.set(i, d);
          this.cache.set(key(i), d);
        }
        check();
        tick();
      }
      for (const k of this.cache.keys()) {
        if (this.cache.size <= KEEP) break;
        this.cache.delete(k);
      }
    }
    return out;
  }

  async process(p: CharPack, r: ShotRequest, progress: (p: Progress) => void): Promise<Preview> {
    const check = this.guard();
    const plan = this.plan(p, r);
    const uniq = [...new Set(plan.frames)];
    let done = 0;
    const map = await this.frames(r, plan, check, () => progress({ done: ++done, total: uniq.length }));
    const v = this.video(r.video);
    const m = steps(plan, map, this.scale(v, r));
    if (!m.order.length) throw new Error('Bu çekimde dövüşçü ayıklanamadı.');
    const images = await Promise.all(
      m.order.map(async (f) => {
        const d = map.get(f) as Done;
        return {
          bitmap: await createImageBitmap(new ImageData(new Uint8ClampedArray(d.rgba), d.w, d.h)),
          x: d.x,
          y: d.y,
        };
      }),
    );
    const show = plan.active === null ? plan.frames[plan.frames.length >> 1] : plan.frames[plan.active];
    return {
      images,
      steps: m.steps,
      active: m.active,
      hit: plan.active === null ? null : (plan.frames[plan.active] ?? null),
      loop: plan.loop,
      taken: r.to - r.from + 1,
      used: m.order.length,
      masked: mostlyMasked(m.order.map((f) => map.get(f)?.mask ?? null)),
      touching: m.order.filter((f) => map.get(f)?.touch).length,
      before: await this.still(v, show ?? r.from, r.flip, 440, 420),
    };
  }

  async build(p: CharPack, reqs: readonly ShotRequest[], progress: (p: Progress) => void): Promise<Built> {
    const check = this.guard();
    const files = new Map<string, Blob>();
    const moves: NewMove[] = [];
    const plans = reqs.map((r) => this.plan(p, r));
    const total = plans.reduce((s, q) => s + new Set(q.frames).size, 0) + reqs.length;
    let done = 0;
    const tick = (): void => progress({ done: ++done, total });
    for (const [i, r] of reqs.entries()) {
      const plan = plans[i] as MovePlan;
      const map = await this.frames(r, plan, check, tick);
      const scale = this.scale(this.video(r.video), r);
      const m = steps(plan, map, scale);
      if (!m.order.length) throw new Error('Bir çekimde dövüşçü ayıklanamadı.');
      const list = m.order.map((f) => map.get(f) as Done);
      const masked = r.mask && mostlyMasked(list.map((d) => d.mask));
      const { pages, at } = shelf(list.map((d) => [d.w, d.h]));
      const sheets: NewMove['pages'] = [];
      for (const [n, size] of pages.entries()) {
        const mine = list.flatMap((d, k) => (at[k]?.p === n ? [{ d, x: at[k].x, y: at[k].y }] : []));
        const color = await sheet(
          size,
          mine.map((q) => ({ ...q, px: q.d.rgba })),
          0.92,
        );
        const mask = masked
          ? await sheet(
              size,
              mine.map((q) => ({ ...q, px: gray(q.d) })),
              0.85,
            )
          : null;
        const name = await digest([color, mask]);
        const ext = color.type === 'image/webp' ? 'webp' : 'png';
        const names: [string, string | null] = [`${name}.${ext}`, mask ? `${name}.m.${ext}` : null];
        files.set(names[0], color);
        if (mask && names[1]) files.set(names[1], mask);
        sheets.push({ files: names, size });
        check();
      }
      const ref = r.ref;
      moves.push({
        ref,
        frames: list.map((d, k) => ({ p: at[k]?.p ?? 0, x: at[k]?.x ?? 0, y: at[k]?.y ?? 0, w: d.w, h: d.h })),
        steps: m.steps,
        loop: plan.loop,
        active: m.active,
        tip: m.active === null ? null : tipAt(plan, map, plan.active as number, scale),
        body: ref.kind === 'slot' ? bodyBox(ref, plan, map, scale * (p.art?.scale ?? 0.5)) : null,
        pages: sheets,
      });
      tick();
    }
    return { moves, files };
  }

  drop(id: number): void {
    this.videos.get(id)?.src.close();
    this.videos.delete(id);
    for (const k of [...this.cache.keys()]) if (k.startsWith(`${id}/`)) this.cache.delete(k);
  }
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Plan adımlarını tekil karelere bağlar; ayıklanamayan karenin süresi önceki adıma eklenir. */
function steps(
  plan: MovePlan,
  map: ReadonlyMap<number, Done>,
  scale: number,
): { order: number[]; steps: Preview['steps']; active: number | null } {
  const order: number[] = [];
  const out: Preview['steps'] = [];
  let active: number | null = null;
  let owed = 0;
  plan.frames.forEach((f, i) => {
    const t = plan.ticks[i] as number;
    const d = map.get(f);
    if (i === plan.active) active = Math.max(0, d ? out.length : out.length - 1);
    if (!d) {
      const last = out.at(-1);
      if (last) last.t += t;
      else owed += t;
      return;
    }
    let k = order.indexOf(f);
    if (k < 0) k = order.push(f) - 1;
    const [ax, ay] = plan.anchors[i] as [number, number];
    out.push({ f: k, t: t + owed, dx: round1((d.x - ax) * scale), dy: round1((d.y - ay) * scale) });
    owed = 0;
  });
  return { order, steps: out, active };
}

function flipPose(p: Pose, w: number): Pose {
  if (!p) return null;
  const sil = new Uint8Array(p.sil.length);
  for (let y = 0; y < SIL_H; y++)
    for (let x = 0; x < SIL_W; x++) sil[y * SIL_W + x] = p.sil[y * SIL_W + SIL_W - 1 - x] as number;
  return {
    ...p,
    box: [w - p.box[2], p.box[1], w - p.box[0], p.box[3]],
    hip: w - p.hip,
    cx: w - p.cx,
    reach: w - p.box[0],
    sil,
  };
}

/** En öndeki nokta: öndeki dolu sütun, dikeyde uçtaki ince bandın ortası. */
function tipOf(c: Cut, flip: boolean, videoW: number): [number, number] {
  const solid = (x: number, y: number): boolean => (c.alpha[y * c.w + (flip ? c.w - 1 - x : x)] as number) > 128;
  const band = Math.max(4, Math.round(c.h / 55));
  let edge = c.w - 1;
  for (; edge > 0; edge--) {
    let n = 0;
    for (let y = 0; y < c.h; y++) if (solid(edge, y)) n++;
    if (n >= 3) break;
  }
  let sum = 0;
  let n = 0;
  for (let y = 0; y < c.h; y++)
    for (let x = Math.max(0, edge - band); x <= edge; x++)
      if (solid(x, y)) {
        sum += y;
        n++;
        break;
      }
  const left = flip ? videoW - c.x - c.w : c.x;
  return [left + edge + 1, c.y + sum / Math.max(n, 1)];
}

/** Gövdenin kutusu: en dolu sütunun %45'inden dolu sütunlar (uzanan kol ve bacak dışarıda kalır). */
function bodyOf(c: Cut, flip: boolean, videoW: number): [number, number, number, number] {
  const col = new Int32Array(c.w);
  for (let y = 0, i = 0; y < c.h; y++)
    for (let x = 0; x < c.w; x++, i++) if ((c.alpha[i] as number) > 128) col[x] = (col[x] as number) + 1;
  const most = Math.max(...col);
  const full = (n: number): boolean => n >= most * 0.45;
  const a = col.findIndex(full);
  const b = col.findLastIndex(full) + 1;
  const [x0, x1] = flip ? [videoW - c.x - b, videoW - c.x - a] : [c.x + a, c.x + b];
  return [x0, c.y, x1, c.y + c.h];
}

function tipAt(plan: MovePlan, map: ReadonlyMap<number, Done>, step: number, scale: number): [number, number] | null {
  const d = map.get(plan.frames[step] ?? -1);
  const a = plan.anchors[step];
  return d && a ? [round1((d.tip[0] - a[0]) * scale), round1((d.tip[1] - a[1]) * scale)] : null;
}

/** Vurulma kutusu önerisi: duruşta ilk, çömelmede son, zıplamada ortadaki kare; taban pikseli, tam sayı. */
function bodyBox(ref: MoveRef, plan: MovePlan, map: ReadonlyMap<number, Done>, scale: number): Box | null {
  const n = plan.frames.length;
  const i =
    ref.kind !== 'slot'
      ? -1
      : ref.slot === 'bekle'
        ? 0
        : ref.slot === 'comel'
          ? n - 1
          : ref.slot === 'zipla'
            ? n >> 1
            : -1;
  const d = map.get(plan.frames[i] ?? -1);
  const a = plan.anchors[i];
  if (!d || !a) return null;
  const [x0, y0, x1, y1] = d.body;
  const top = Math.round((y0 - a[1]) * scale);
  const bottom = Math.min(0, Math.round((y1 - a[1]) * scale));
  const left = Math.round((x0 - a[0]) * scale);
  // saçın ve parmak ucunun payı: kutu gövdeden biraz küçük, oyuncu haksız vuruş yemez
  const trim = Math.round((bottom - top) * 0.04);
  return {
    x: left,
    y: top + trim,
    w: Math.max(10, Math.round((x1 - a[0]) * scale) - left),
    h: Math.max(10, bottom - top - trim),
  };
}

function gray(d: Done): Uint8Array {
  const out = new Uint8Array(d.w * d.h * 4);
  for (let i = 0; i < d.w * d.h; i++) {
    const v = d.mask?.[i] ?? 0;
    out[i * 4] = v;
    out[i * 4 + 1] = v;
    out[i * 4 + 2] = v;
    out[i * 4 + 3] = 255;
  }
  return out;
}

async function sheet(
  [w, h]: [number, number],
  list: readonly { d: Done; x: number; y: number; px: Uint8Array }[],
  quality: number,
): Promise<Blob> {
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('2D bağlam yok');
  for (const { d, x, y, px } of list) g.putImageData(new ImageData(new Uint8ClampedArray(px), d.w, d.h), x, y);
  return c.convertToBlob({ type: 'image/webp', quality });
}

async function digest(blobs: readonly (Blob | null)[]): Promise<string> {
  const all = await new Blob(blobs.filter((b) => b !== null)).arrayBuffer();
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', all));
  return `h-${Array.from(h.subarray(0, 10), (b) => b.toString(16).padStart(2, '0')).join('')}`;
}
