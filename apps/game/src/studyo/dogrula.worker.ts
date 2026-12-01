/// <reference lib="webworker" />
import type { CharPack } from '../karakter/paket';
import { judge } from './dogrula';

/** Kombo doğrulayıcı işçisi: Stüdyo'dan paketi alır, sınar, sırasıyla yanıtlar. */
self.onmessage = (e: MessageEvent<{ seq: number; pack: CharPack }>) => {
  self.postMessage({ seq: e.data.seq, verdicts: judge(e.data.pack) });
};
