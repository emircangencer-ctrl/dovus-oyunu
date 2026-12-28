import type { CharPack } from '../../karakter/paket';
import type { Ask, Built, Preview, Progress, Reply, ShotRequest, VideoInfo } from './ileti';

/** Video işçisinin ana sayfadaki yüzü. `stop` son istenen işlemeyi keser (sözü null ile biter); okunan video
 *  ve diğer işler sürer. */
export type VideoJob = {
  open(file: Blob, on: (p: Progress) => void): Promise<VideoInfo | null>;
  process(pack: CharPack, req: ShotRequest, on: (p: Progress) => void): Promise<Preview | null>;
  build(pack: CharPack, reqs: ShotRequest[], on: (p: Progress) => void): Promise<Built | null>;
  drop(video: number): void;
  stop(): void;
  close(): void;
};

type Waiting = { on?: (p: Progress) => void; ok: (v: unknown) => void; fail: (e: Error) => void };

export function createVideoJob(): VideoJob {
  const worker = new Worker(new URL('./isci.ts', import.meta.url), { type: 'module' });
  const waiting = new Map<number, Waiting>();
  let seq = 0;
  let processing = 0;
  worker.onmessage = (e: MessageEvent<Reply>) => {
    const r = e.data;
    const w = waiting.get(r.seq);
    if (!w) return;
    if ('progress' in r) {
      w.on?.(r.progress);
      return;
    }
    waiting.delete(r.seq);
    if ('error' in r) w.fail(new Error(r.error));
    else w.ok('done' in r ? r.done : null);
  };
  // işçi hiç açılamazsa ya da çökerse bekleyenler sonsuza dek beklemesin
  worker.onerror = (e) => {
    e.preventDefault();
    for (const w of waiting.values()) w.fail(new Error(`Video işleme durdu: ${e.message || 'bilinmeyen hata'}`));
    waiting.clear();
  };
  const ask = <T>(a: Ask, on?: (p: Progress) => void): Promise<T | null> =>
    new Promise((ok, fail) => {
      const n = ++seq;
      waiting.set(n, { on, ok: ok as (v: unknown) => void, fail });
      worker.postMessage({ seq: n, ask: a });
    });
  return {
    open: (file, on) => ask({ op: 'ac', file }, on),
    process: (pack, req, on) => {
      const p = ask<Preview>({ op: 'isle', pack, req }, on);
      processing = seq;
      return p;
    },
    build: (pack, reqs, on) => ask({ op: 'kur', pack, reqs }, on),
    drop: (video) => void ask({ op: 'birak', video }),
    stop: () => worker.postMessage({ dur: processing }),
    close: () => {
      worker.terminate();
      for (const w of waiting.values()) w.ok(null);
      waiting.clear();
    },
  };
}
