import { fxToPx } from '@dovus/engine';
import { bodyBox, cameraX, def, type Fighter, type FightState, FLOOR_Y, hitbox, hurtbox, ST } from '@dovus/fight';
import { hex, type Rgb, type SpriteRenderer, type Tex } from '@dovus/render';
import { createCharDrawer } from '../karakter/cizim';
import type { CharArt } from '../karakter/yukle';
import { burst, drawEffect, drawFireball, type Effect, type FxAtlas, stepEffects } from '../sahne/efekt';
import { glowCanvas, type StageView } from '../sahne/sahne';
import { BASE_HEIGHT } from '../viewport/scale';

/**
 * Dövüş sahnesini ekran kartında, çizim tamponunun kendi çözünürlüğünde çizer: HD Kapadokya sahnesi (yüklenene dek
 * düz gök), paketten resimli dövüşçüler (dokuları gelene dek ya da dokusuz pakette kutu), yumuşak gölgeler, HD vuruş kıvılcımları; Antrenman'da vurulabilir (yeşil) ve vuran
 * (kırmızı) kutular. Konumlar son iki oyun adımı arasında ara değerlenir (60 Hz üstü ekranlarda akıcı).
 * Durumu yalnız okur; görsel canlandırmalar (balonlar, kıvılcımlar, seyirci) oyun mantığına girmez.
 */

export interface FightPalette {
  readonly sky: Rgb;
  readonly floor: Rgb;
  readonly p1: Rgb;
  readonly p1Dark: Rgb;
  readonly p2: Rgb;
  readonly p2Dark: Rgb;
  readonly block: Rgb;
  readonly hurtLine: Rgb;
  readonly hitLine: Rgb;
}

/** Renkler tasarım token'larından (CSS değişkenleri); token dışı renk yok. */
export function readFightPalette(): FightPalette {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string): Rgb => hex(css.getPropertyValue(`--${name}`).trim() || '#ff00ff');
  return {
    sky: v('sky-900'),
    floor: v('navy-900'),
    p1: v('ember-500'),
    p1Dark: v('ember-700'),
    p2: v('volt-500'),
    p2Dark: v('blue-700'),
    block: v('cyan-400'),
    hurtLine: v('go-500'),
    hitLine: v('stop-500'),
  };
}

export interface FightView {
  /** Sahne yüklenince bağlanır (o zamana dek düz gök çizilir). */
  setStage(stage: StageView): void;
  /** s: şimdiki adım, prev: bir önceki; a: aradaki kesir (0..1); w,h: çizim tamponu. */
  draw(s: FightState, prev: FightState, a: number, showBoxes: boolean, w: number, h: number): void;
  /** Dövüşçünün çizimi (dokular gelince); color: paketteki renk sırası. */
  setArt(i: 0 | 1, art: CharArt | null, color: number): void;
  /** son çizilen canlandırmanın adı ya da 'kutu' (testler) */
  drawn(i: 0 | 1): string;
  /** ekrana özgü dokuları bırak (sahne, efekt atlası ve karakter dokuları paylaşılır, kalır) */
  release(): void;
}

const WARM = ['#fffdf2', '#ffd75a', '#ff8a2a'];
const COOL = ['#f2fbff', '#9ee7ff', '#3aa8ff'];
/** Bu kadar taban pikselinden uzun sıçrama ara değerlenmez (raunt başı yerleşme gibi). */
const SNAP = 64;

const attacking = (f: Fighter): boolean => f.state === ST.ATTACK || f.state === ST.AIR_ATTACK;
/** gölge çizim seçeneği: tek nesne, yerinde güncellenir */
const SHADOW_OPT: { alpha: number } = { alpha: 1 };

export function createFightView(r: SpriteRenderer, pal: FightPalette, fx: FxAtlas): FightView {
  let stage: StageView | null = null;
  const shadow: Tex = r.texture(
    glowCanvas(64, [
      [0, 'rgba(24,8,20,0.6)'],
      [0.6, 'rgba(24,8,20,0.32)'],
      [1, 'rgba(24,8,20,0)'],
    ]),
  );
  const effects: Effect[] = [];
  /** görsel saat: son işlenen oyun karesi (canlandırmalar adım adım ilerler) */
  let vf = -1;
  let lastSpark = -1;
  let heavyShake = false;
  let K = 1;
  let cam = 0;
  /** sarsıntının dikey payı (taban pikseli) */
  let shakeY = 0;
  const arts: [CharArt | null, CharArt | null] = [null, null];
  const colors: [number, number] = [0, 0];
  const drawnNames: [string, string] = ['kutu', 'kutu'];
  const drawer = createCharDrawer(r);

  const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

  /** taban pikseli dikdörtgen → tampon pikseli */
  function box(x: number, y: number, w: number, h: number, c: Rgb, alpha = 1): void {
    r.rect((x - cam) * K, (y + shakeY) * K, w * K, h * K, c[0], c[1], c[2], alpha);
  }

  function outline(b: { x: number; y: number; w: number; h: number }, dx: number, c: Rgb): void {
    const x = fxToPx(b.x) + dx;
    const y = fxToPx(b.y);
    const w = fxToPx(b.w);
    const h = fxToPx(b.h);
    box(x, y, w, 2, c);
    box(x, y + h - 2, w, 2, c);
    box(x, y, 2, h, c);
    box(x + w - 2, y, 2, h, c);
  }

  function drawFighter(s: FightState, prev: FightState, i: 0 | 1, a: number, showBoxes: boolean): void {
    const f: Fighter = s.fighters[i];
    const p: Fighter = prev.fighters[i];
    const d = def(s, i);
    const fx0 = fxToPx(f.x);
    const fy0 = fxToPx(f.y);
    const jump = Math.abs(fxToPx(p.x) - fx0) > SNAP || Math.abs(fxToPx(p.y) - fy0) > SNAP;
    // ara değerleme: şimdiki konumdan bir önceki adıma doğru (1-a) kadar geri
    const dx = jump ? 0 : (fxToPx(p.x) - fx0) * (1 - a);
    const dy = jump ? 0 : (fxToPx(p.y) - fy0) * (1 - a);
    const body = bodyBox(f, d);
    const x = fxToPx(body.x) + dx;
    const y = fxToPx(body.y) + dy;
    const w = fxToPx(body.w);
    const h = fxToPx(body.h);
    const main = i === 0 ? pal.p1 : pal.p2;
    const dark = i === 0 ? pal.p1Dark : pal.p2Dark;

    const art = arts[i];
    // yumuşak gölge: yükseldikçe küçülür ve solar
    const foot = fx0 + dx;
    const lift = Math.max(0, FLOOR_Y - (fy0 + dy));
    const sk = Math.max(0.45, 1 - lift / 260);
    const sw = (art?.pack.art?.shadow ?? 46) * sk;
    SHADOW_OPT.alpha = sk;
    r.quad(
      shadow,
      0,
      0,
      shadow.w,
      shadow.h,
      (foot - sw - cam) * K,
      (FLOOR_Y - 7 * sk + shakeY) * K,
      sw * 2 * K,
      14 * sk * K,
      SHADOW_OPT,
    );

    // gövde: sersemken ya da kalkarken soluk; dokunulmazken titrer
    const flicker = f.invuln > 0 && (s.frame & 2) === 0;
    const alpha = f.state === ST.KO ? 0.55 : flicker ? 0.35 : 1;
    if (art) {
      drawnNames[i] = drawer.draw(art, d, f, (foot - cam) * K, (fy0 + dy + shakeY) * K, K, colors[i], alpha);
      if (drawnNames[i] !== 'kutu') {
        if (showBoxes) {
          const hu = hurtbox(f, d);
          if (hu) outline(hu, dx, pal.hurtLine);
          const hit = hitbox(f, d);
          if (hit) outline(hit, dx, pal.hitLine);
        }
        return;
      }
    }
    drawnNames[i] = 'kutu';
    box(x, y, w, h, dark, alpha);
    box(x + 4, y + 4, w - 8, h - 8, main, alpha);
    // baş: gövdenin üst kısmı, baktığı yöne kayık
    if (f.state !== ST.KO && f.state !== ST.KNOCKDOWN)
      box(f.facing === 1 ? x + w - 26 : x + 6, y + 10, 20, 14, dark, alpha);
    // blokta camgöbeği kalkan çizgisi (öne bakan kenar)
    if (f.state === ST.BLOCK_ST || f.state === ST.BLOCK_CR) box(f.facing === 1 ? x + w : x - 6, y, 6, h, pal.block);
    // vuruş: aktif karelerde uzuv olarak
    const hit = hitbox(f, d);
    if (hit) {
      const hx = fxToPx(hit.x) + dx;
      const hy = fxToPx(hit.y) + dy;
      const hw = fxToPx(hit.w);
      const hh = fxToPx(hit.h);
      box(hx, hy, hw, hh, main);
      box(hx, hy + hh - 4, hw, 4, dark);
    }
    if (showBoxes) {
      const hu = hurtbox(f, d);
      if (hu) outline(hu, dx, pal.hurtLine);
      if (hit) outline(hit, dx, pal.hitLine);
    }
  }

  /** Görsel saati oyun karesine getir: sahne canlandırmaları ve efektler adım adım; yeni kıvılcımı doğur. */
  function advance(s: FightState): void {
    if (vf < 0 || s.frame < vf) {
      vf = s.frame;
      effects.length = 0;
      lastSpark = -1;
    }
    while (vf < s.frame) {
      vf++;
      stage?.step(vf);
      if (effects.length) stepEffects(effects);
    }
    if (s.sparkKind !== 0 && s.sparkFrame >= 0 && s.sparkFrame !== lastSpark) {
      lastSpark = s.sparkFrame;
      // sahne pikseli (taban pikselinin iki katı)
      const sx = fxToPx(s.sparkX) * 2;
      const sy = fxToPx(s.sparkY) * 2;
      const dir: 1 | -1 = s.fighters[0].x <= s.fighters[1].x ? 1 : -1;
      const heavy = s.hitstop >= 10;
      heavyShake = heavy && s.sparkKind === 1;
      if (s.sparkKind === 2) {
        effects.push({ kind: 'kivilcim_hafif', x: sx, y: sy, dir, t: 0, life: 6 });
        burst(effects, sx, sy, 5, s.frame + 7, COOL);
      } else {
        effects.push({
          kind: heavy ? 'kivilcim_agir' : 'kivilcim_hafif',
          x: sx,
          y: sy,
          dir,
          t: 0,
          life: heavy ? 9 : 7,
        });
        burst(effects, sx, sy, heavy ? 12 : 6, s.frame + 3, WARM);
        if (heavy) stage?.cheer(0.5);
      }
    }
  }

  return {
    setStage(st) {
      stage = st;
    },
    setArt(i, art, color) {
      arts[i] = art;
      colors[i] = color;
    },
    drawn(i) {
      return drawnNames[i];
    },
    release() {
      r.release(shadow);
    },
    draw(s, prev, a, showBoxes, w, h) {
      K = h / BASE_HEIGHT;
      advance(s);
      // ağır isabette kısa sarsıntı (görsel; mantığa girmez), taban pikseli
      const shaking = heavyShake && s.hitstop > 0;
      cam = lerp(cameraX(prev), cameraX(s), a) + (shaking ? (s.frame % 2 === 0 ? 2.5 : -2.5) : 0);
      shakeY = shaking ? (s.frame % 4 < 2 ? 1.5 : -1) : 0;
      if (stage) stage.draw(cam * 2, s.frame + a, K / 2, 0, shakeY * 2);
      else {
        r.rect(0, 0, w, FLOOR_Y * K, pal.sky[0], pal.sky[1], pal.sky[2]);
        r.rect(0, FLOOR_Y * K, w, h - FLOOR_Y * K, pal.floor[0], pal.floor[1], pal.floor[2]);
      }
      if (attacking(s.fighters[0])) {
        drawFighter(s, prev, 1, a, showBoxes);
        drawFighter(s, prev, 0, a, showBoxes);
      } else {
        drawFighter(s, prev, 0, a, showBoxes);
        drawFighter(s, prev, 1, a, showBoxes);
      }
      // mermiler (simülasyondaki konum, iki adım arasında ara değerli)
      for (let i = 0; i < 2; i++) {
        const sh = s.shots[i];
        if (!sh) continue;
        const ps = prev.shots[i];
        const x = fxToPx(
          ps && ps.attack === sh.attack && Math.abs(ps.x - sh.x) < 8192 ? ps.x + (sh.x - ps.x) * a : sh.x,
        );
        drawFireball(r, fx, (x - cam) * 2, fxToPx(sh.y) * 2, sh.vx >= 0 ? 1 : -1, s.frame + a, 46, K / 2);
      }
      for (const e of effects) drawEffect(r, fx, e, cam * 2, a, K / 2);
    },
  };
}
