/** Sahne ve efekt dokuları uygulama boyunca bir kez yüklenir; dövüşe her girişte yeniden kullanılır. */
import type { SpriteRenderer } from '@dovus/render';
import { bakeFx, type FxAtlas } from './efekt';
import { loadStage, type StageView } from './sahne';

const stages = new WeakMap<SpriteRenderer, Promise<StageView>>();
const atlases = new WeakMap<SpriteRenderer, FxAtlas>();

/** İlk sahne: Kapadokya arenası. Menüdeyken arka planda yüklenmeye başlar. */
export function kapadokya(r: SpriteRenderer): Promise<StageView> {
  let p = stages.get(r);
  if (!p) {
    p = loadStage(r, '/sahneler/kapadokya/');
    stages.set(r, p);
    // yükleme düşerse bir sonraki istekte yeniden denenir
    p.catch(() => stages.delete(r));
  }
  return p;
}

export function fxAtlas(r: SpriteRenderer): FxAtlas {
  let a = atlases.get(r);
  if (!a) {
    a = bakeFx(r);
    atlases.set(r, a);
  }
  return a;
}
