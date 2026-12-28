/// <reference lib="webworker" />
import { Stopped, VideoLine } from './hat';
import type { Ask, Progress, Reply } from './ileti';

/** Video işçisi: istekler sırayla; 'dur' süren işi keser. */
const line = new VideoLine();
let chain: Promise<void> = Promise.resolve();
const post = (r: Reply, move: Transferable[] = []): void => self.postMessage(r, move);

self.onmessage = (e: MessageEvent<{ seq: number; ask: Ask } | 'dur'>) => {
  if (e.data === 'dur') {
    line.stop();
    return;
  }
  const { seq, ask } = e.data;
  chain = chain.then(async () => {
    let last = 0;
    const progress = (p: Progress): void => {
      // saniyede en çok ~30 ileti; son kare hep bildirilir
      const now = performance.now();
      if (now - last < 33 && p.done < p.total) return;
      last = now;
      post({ seq, progress: p });
    };
    try {
      if (ask.op === 'ac') post({ seq, done: await line.open(ask.file, progress) });
      else if (ask.op === 'isle') {
        const r = await line.process(ask.pack, ask.req, progress);
        post(
          { seq, done: r },
          r.images.map((i) => i.bitmap),
        );
      } else if (ask.op === 'kur') post({ seq, done: await line.build(ask.pack, ask.reqs, progress) });
      else {
        line.drop(ask.video);
        post({ seq, done: null });
      }
    } catch (err) {
      if (err instanceof Stopped) post({ seq, stopped: true });
      else post({ seq, error: err instanceof Error ? err.message : String(err) });
    }
  });
};
