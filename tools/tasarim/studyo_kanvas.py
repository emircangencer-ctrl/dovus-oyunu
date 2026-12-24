"""Stüdyo ekran tasarımları (SysKO — Ekran Tasarımları tuvaline 6 yeni çalışma yüzeyi)."""
import json, os

ROOT = '/home/claude/canvas-studyo/project'
B = {
    'bekle': '/_blob/851e3b930035c83223a09364efbf74c9',
    'agir': '/_blob/397640ad632ad61aab770f80781b0741',
    'hafif': '/_blob/a5f548c5bc6c72deb1e5019b55acc7e3',
    'tekme_ok': '/_blob/1d859bde65ad71bb88e7a43b1a409f17',
    'g_yuru': '/_blob/97dc6590874d8059451d63aa4f52b12e',
    'g_tekme': '/_blob/f0f3a80e4ac9ad782d76bd26c5b65f32',
    'g_ozel': '/_blob/374358ce6b9bfd29f9a23f2fd623e67b',
    'g_darbe': '/_blob/7385a45bd0c0d56aa50e1fbe8e2b5e03',
    'dene': '/_blob/ae0fc37ae152351d3a3c88f8fb172773',
}
T = ['6423475482ca67c3edffc0379e521e07', '589385da7b035740dfeb25a31832d3b1', '5208e08b71927b353d06d66264be1e10',
     '2d01cc9cbe8a693d92ee9f075b681f56', 'bf7908d2fd26635ea0248785c691b903', 'e4416ca6f1ed23eaa95ee25a8f95d500',
     '2c3df350909bec53e3645cc6218909a3', 'b0b705e7ae1dd6a180782784b2add619', '0884710f5be630f4743820ea652590ca',
     '090284784be81890ade5e3e8a466f669', '76ba7edae78c2846a3e84d935caf5944', 'ca8c4089800f84eea854a66195d1b010',
     '4a484be2ee90dbf8ee2e7602f40a1525']

CSS = """body{margin:0}
.cap{display:block;font:400 26.667px/1 var(--font-pixel);color:var(--text-muted);letter-spacing:.04em;margin:0;padding:14px 24px 8px}
.mv{display:flex;align-items:center;width:100%;height:44px;padding:0 24px;box-sizing:border-box;background:none;border:0;color:var(--text-primary);font:400 32px/1 var(--font-pixel);text-align:left}
.mv.is-on{background:var(--navy-600);box-shadow:inset 6px 0 0 var(--ember-500)}
.dot{display:inline-block;width:14px;height:14px;border-radius:50%;margin-right:16px;flex:none}
.d-ok{background:var(--go-500)}
.d-ph{box-shadow:inset 0 0 0 3px var(--gold-400)}
.d-no{box-shadow:inset 0 0 0 3px var(--ink-500)}
.fd{display:flex;justify-content:space-between;align-items:center;height:46px;padding:0 24px;font:400 32px/1 var(--font-pixel);color:var(--text-secondary)}
.fd b{font-weight:400;color:var(--text-primary)}
.stp{display:inline-flex;align-items:center;gap:6px}
.stp button{width:34px;height:40px;border:0;background:var(--navy-700);color:var(--text-secondary);font:400 32px/1 var(--font-pixel)}
.stp b{display:inline-block;min-width:64px;text-align:center;background:var(--navy-900);box-shadow:inset 0 0 0 2px var(--navy-600);padding:4px 0;font-weight:400;color:var(--text-primary)}
.chk{background:repeating-conic-gradient(var(--navy-800) 0 25%, var(--navy-700) 0 50%) 0 0 / 40px 40px}
.tl{display:flex;flex-direction:column;align-items:center;justify-content:space-between;width:62px;height:104px;padding:4px 0;box-sizing:border-box;background:var(--navy-800);box-shadow:inset 0 0 0 2px var(--navy-600);font:400 26.667px/1 var(--font-pixel);color:var(--text-muted)}
.tl img{height:62px}
.tl.is-on{box-shadow:inset 0 0 0 4px var(--ember-500);color:var(--text-primary)}
.mini{display:inline-flex;align-items:center;gap:8px;height:44px;padding:0 16px;border:0;background:var(--navy-800);box-shadow:inset 0 0 0 2px var(--navy-600);color:var(--text-secondary);font:400 28px/1 var(--font-pixel)}
.mini.is-on{background:var(--navy-600);color:var(--text-primary);box-shadow:inset 0 0 0 2px var(--ember-500)}
.mini svg{width:22px;height:22px}
.sw{display:inline-block;width:18px;height:18px;flex:none}
.card{position:absolute;box-sizing:border-box}
.k{display:inline-flex;align-items:center;justify-content:center;min-width:44px;height:44px;padding:0 10px;box-sizing:border-box;background:var(--navy-700);box-shadow:inset 0 -4px 0 var(--navy-900),inset 0 0 0 2px var(--navy-600);font:400 28px/1 var(--font-pixel);color:var(--text-primary)}
.seq{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font:400 30px/1 var(--font-pixel);color:var(--text-secondary)}
.seq svg{width:34px;height:34px}
.okt{color:var(--go-500)}
.bad{color:var(--stop-300)}
.warn{color:var(--gold-300)}
.bar{height:12px;background:var(--navy-900);box-shadow:inset 0 0 0 2px var(--navy-600);position:relative}
.bar i{position:absolute;left:2px;top:2px;bottom:2px;background:var(--go-500)}
"""

HEAD = """<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
<link rel="stylesheet" href="/_blob/1175b57831adf53de9e9795d8a929a8c">
</head>
<body>
<x-dc>
<helmet><style>
{css}</style></helmet>
<div class="scr">
"""
BG = '  <img class="scr-bg" src="/_blob/577fbaa8cd849b446681e0579d36c056" alt=""><div class="scr-dim"></div>\n'
TAIL = """</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":1920,"height":1080}}'>
class Component extends DCLogic {
  renderVals() {
    return {};
  }
}
</script>
</body>
</html>
"""


def arrow(deg, size=34, color='currentColor'):
    """Yön oku (0° = sağ, saat yönünde)."""
    return (f'<svg viewBox="0 0 24 24" width="{size}" height="{size}" aria-hidden="true"><g transform="rotate({deg} 12 12)">'
            f'<path d="M4 12h15M13 6l6 6-6 6" fill="none" stroke="{color}" stroke-width="3" stroke-linecap="square"/></g></svg>')


DIRS = {'d': 90, 'dr': 45, 'r': 0, 'dl': 135, 'l': 180}
PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z" fill="currentColor"/></svg>'
LOOP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a7 7 0 0 1 12-5l3 3M20 12a7 7 0 0 1-12 5l-3-3M19 4v6h-6M5 20v-6h6" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>'
CHECK = '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M4 12l5 5L20 6" fill="none" stroke="var(--go-500)" stroke-width="3.5"/></svg>'
CROSS = '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" fill="none" stroke="var(--stop-300)" stroke-width="3.5"/></svg>'
WARN = '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M12 3l10 18H2z" fill="none" stroke="var(--gold-300)" stroke-width="2.5"/><path d="M12 10v5M12 17v2" stroke="var(--gold-300)" stroke-width="2.5"/></svg>'


def header(title, tab=None, buttons=True):
    h = f'  <div class="scr-title"><h1 class="ui-title">{title}</h1></div>\n'
    if tab is not None:
        tabs = ['HAREKETLER', 'KOMUTLAR VE KOMBOLAR', 'VİDEODAN EKLE', 'SÜRÜMLER']
        h += '  <div class="tabs" style="position: absolute; left: 64px; top: 176px">' + ''.join(
            f'<span class="tab{" is-on" if t == tab else ""}"><span>{t}</span></span>' for t in tabs) + '</div>\n'
    if buttons:
        h += ('  <div style="position: absolute; right: 64px; top: 60px; display: flex; gap: 24px; align-items: center">'
              '<span class="chip">YALNIZ SANA AÇIK</span>'
              '<button class="ds-button ds-button--secondary" style="min-width: 0"><span>DENE</span></button>'
              '<button class="ds-button" style="min-width: 0"><span>YAYINLA</span></button></div>\n')
    return h


def write(name, title, body, bg=True):
    html = HEAD.format(title=title, css=CSS) + (BG if bg else '') + body + TAIL
    with open(os.path.join(ROOT, name), 'w') as f:
        f.write(html)


# ---------- 18 · Karakterler ----------
def karakterler():
    b = header('KARAKTER STÜDYOSU', buttons=False)
    b += ('  <div style="position: absolute; right: 64px; top: 72px; display: flex; gap: 24px; align-items: center">'
          '<span class="chip">YALNIZ SANA AÇIK · YÖNETİCİ</span></div>\n')
    b += '  <p class="note" style="position: absolute; left: 64px; top: 176px; margin: 0; font: 400 32px/1.2 var(--font-pixel); color: var(--text-secondary)">Karakterleri burada hazırlarsın: videodan hareket ekle, kareleri ve kutuları ayarla, dene, yayınla.</p>\n'
    # Pehlivan
    b += f'''  <section class="ds-panel card" style="left: 64px; top: 260px; width: 560px; height: 700px; min-width: 0; padding: 0" aria-label="Pehlivan">
    <div class="chk" style="height: 360px; display: flex; justify-content: center; align-items: flex-end; position: relative"><img src="{B['bekle']}" alt="Pehlivan bekleme duruşu" style="height: 340px"><span class="chip" style="position: absolute; left: 16px; top: 16px; color: var(--go-300)">OYUNDA · SÜRÜM 1</span></div>
    <div style="padding: 20px 24px 0; display: flex; flex-direction: column; gap: 14px">
      <span class="ds-plate pixel-l" style="color: var(--ember-400)">PEHLİVAN</span>
      <div class="fd" style="padding: 0"><span>Hareketler</span><b>11 / 36 hazır</b></div>
      <div class="bar"><i style="width: 30%"></i></div>
      <div class="fd" style="padding: 0"><span>Kombolar</span><b class="okt">3 / 3 gerçek</b></div>
      <div class="fd" style="padding: 0"><span>Doku belleği</span><b class="warn">164 MB · sınır 128</b></div>
      <div style="display: flex; gap: 16px; margin-top: 8px"><button class="ds-button" style="min-width: 0; flex: 1"><span>DÜZENLE</span></button><button class="ds-button ds-button--secondary" style="min-width: 0; flex: 1"><span>DENE</span></button></div>
    </div>
  </section>
'''
    # Kukla
    b += '''  <section class="ds-panel card" style="left: 680px; top: 260px; width: 560px; height: 700px; min-width: 0; padding: 0" aria-label="Kukla">
    <div class="chk" style="height: 360px; position: relative" role="img" aria-label="Kukla: kutu çizimli antrenman dövüşçüsü">
      <div style="position: absolute; left: 230px; top: 120px; width: 100px; height: 220px; background: var(--ember-700)"></div>
      <div style="position: absolute; left: 236px; top: 126px; width: 88px; height: 208px; background: var(--ember-500)"></div>
      <div style="position: absolute; left: 290px; top: 140px; width: 28px; height: 20px; background: var(--ember-700)"></div>
      <span class="chip" style="position: absolute; left: 16px; top: 16px">YERLEŞİK · KUTU ÇİZİM</span>
    </div>
    <div style="padding: 20px 24px 0; display: flex; flex-direction: column; gap: 14px">
      <span class="ds-plate pixel-l" style="color: var(--volt-400)">KUKLA</span>
      <div class="fd" style="padding: 0"><span>Kare verisi</span><b>tam · 15 saldırı</b></div>
      <div class="fd" style="padding: 0"><span>Kombolar</span><b class="okt">3 / 3 gerçek</b></div>
      <div class="fd" style="padding: 0"><span>Çizim</span><b>yok (kutular)</b></div>
      <p style="margin: 0; font: 400 28px/1.2 var(--font-pixel); color: var(--text-muted)">Yeni karaktere taban olur: kare verisini kopyala, üstüne çizim ekle.</p>
      <div style="display: flex; gap: 16px"><button class="ds-button ds-button--secondary" style="min-width: 0; flex: 1"><span>KOPYALA → YENİ</span></button></div>
    </div>
  </section>
'''
    # Yeni
    b += f'''  <section class="card" style="left: 1296px; top: 260px; width: 560px; height: 700px; border: 4px dashed var(--navy-600); background: rgba(10,14,30,.55); padding: 48px 40px; display: flex; flex-direction: column; gap: 24px" aria-label="Yeni karakter">
    <svg viewBox="0 0 24 24" width="96" height="96" aria-hidden="true"><path d="M12 3v18M3 12h18" stroke="var(--ember-400)" stroke-width="2.5"/></svg>
    <h2 class="ds-plate pixel-l" style="margin: 0; color: var(--text-primary)">YENİ KARAKTER</h2>
    <p style="margin: 0; font: 400 32px/1.25 var(--font-pixel); color: var(--text-secondary)">Canva videolarını buraya sürükle ya da kuklanın kare verisinden başla.</p>
    <ol style="margin: 0; padding-left: 36px; font: 400 30px/1.6 var(--font-pixel); color: var(--text-secondary)">
      <li>Videoları ekle</li><li>Çekimleri hareketlere dağıt</li><li>Kareleri ve kutuları ayarla</li><li>Dene, sonra yayınla</li>
    </ol>
    <button class="ds-button" style="min-width: 0; margin-top: auto"><span>VİDEO SEÇ</span></button>
  </section>
'''
    b += '  <div class="hints"><span><span class="key"><i class="ico ico-left"></i><i class="ico ico-right"></i></span>Seç</span><span><span class="key">Enter</span>Aç</span><span><span class="key">Esc</span>Oyuna dön</span></div>\n'
    write('StudyoKarakterler.dc.html', 'Stüdyo · Karakterler', b)


# ---------- 19 · Hareket düzenleyici ----------
def duzenleyici():
    b = header('PEHLİVAN', 'HAREKETLER')
    # sol: hareket listesi
    rows = [('cap', 'DURUŞ VE HAREKET'), ('ok', 'Bekle'), ('ok', 'Yürü ileri'), ('ok', 'Yürü geri'), ('ok', 'Koş'),
            ('ph', 'Çömel'), ('no', 'Zıpla'), ('cap', 'AYAKTA'), ('ok', 'Hafif Yumruk'), ('ph', 'Hafif Tekme'),
            ('on', 'Ağır Yumruk'), ('ok', 'Ağır Tekme'), ('cap', 'ÖZEL'), ('ok', 'Ateş Topu'), ('ph', 'Ejder Yumruğu')]
    b += '  <section class="ds-panel" style="position: absolute; left: 64px; top: 272px; width: 400px; height: 720px; min-width: 0; padding: 8px 0; box-sizing: border-box" aria-label="Hareketler">\n'
    b += '    <div class="fd" style="height: 44px"><span>36 hareket</span><b class="okt">11 hazır</b></div>\n'
    for kind, label in rows:
        if kind == 'cap':
            b += f'    <h2 class="cap">{label}</h2>\n'
        else:
            dot = {'ok': 'd-ok', 'on': 'd-ok', 'ph': 'd-ph', 'no': 'd-no'}[kind]
            on = ' is-on' if kind == 'on' else ''
            b += f'    <button class="mv{on}"><span class="dot {dot}"></span>{label}</button>\n'
    b += '    <p class="cap" style="padding-top: 10px">… ve 21 hareket daha</p>\n  </section>\n'

    # orta: sahne
    S = 0.9
    fx, fy = 450, 470
    def bx(x, y, w, h):  # taban pikseli → sahne kutusu (sprite pikseli = taban × 2)
        k = 2 * S
        return f'left: {fx + x * k:.0f}px; top: {fy + y * k:.0f}px; width: {w * k:.0f}px; height: {h * k:.0f}px'
    sl, st, sw, sh = fx + (-176.4) * S, fy + (-459.3) * S, 404 * S, 465 * S
    b += f'''  <section class="chk" style="position: absolute; left: 496px; top: 272px; width: 900px; height: 500px; overflow: hidden" aria-label="Kare görünümü">
    <img src="{B['agir']}" alt="Ağır yumruk, vuruş karesi" style="position: absolute; left: {sl:.0f}px; top: {st:.0f}px; width: {sw:.0f}px; height: {sh:.0f}px">
    <div class="box-hurt" style="{bx(-45, -240, 90, 240)}"></div>
    <div class="box-hit" style="{bx(12, -216, 99, 45)}"></div>
    <div style="position: absolute; left: 0; right: 0; top: {fy}px; height: 3px; background: var(--ink-500)"></div>
    <div style="position: absolute; left: {fx - 14}px; top: {fy - 1}px; width: 28px; height: 4px; background: var(--cyan-400)"></div>
    <div style="position: absolute; left: {fx - 1}px; top: {fy - 14}px; width: 4px; height: 28px; background: var(--cyan-400)"></div>
    <span class="ds-plate" style="position: absolute; left: 16px; top: 16px; font: 400 32px/1 var(--font-pixel)">KARE 5 / 13 · <span style="color: var(--stop-300)">VURUŞ</span></span>
    <span class="ds-plate" style="position: absolute; right: 16px; top: 16px; font: 400 32px/1 var(--font-pixel)">%90</span>
  </section>
'''
    # araç çubuğu
    b += f'''  <div style="position: absolute; left: 496px; top: 788px; width: 900px; display: flex; gap: 10px; align-items: center">
    <button class="mini" aria-label="Önceki kare"><i class="ico ico-left"></i></button>
    <button class="mini is-on" aria-label="Oynat">{PLAY}</button>
    <button class="mini" aria-label="Sonraki kare"><i class="ico ico-right"></i></button>
    <button class="mini is-on" aria-label="Döngü">{LOOP}</button>
    <button class="mini">1×</button><button class="mini is-on">¼</button>
    <span style="flex: 1"></span>
    <button class="mini is-on"><span class="sw" style="background: var(--go-500)"></span>VURULMA</button>
    <button class="mini"><span class="sw" style="background: var(--stop-500)"></span>VURUŞ</button>
    <button class="mini"><span class="sw" style="background: var(--cyan-400)"></span>AYAK</button>
  </div>
'''
    # zaman çizelgesi
    durs = [1, 2, 1, 3, 4, 2, 1, 2, 4, 2, 2, 2, 2]
    b += '  <section style="position: absolute; left: 496px; top: 852px; width: 900px" aria-label="Zaman çizelgesi">\n'
    b += '    <h2 class="cap" style="padding: 0 0 8px">ZAMAN ÇİZELGESİ · oyunda 29 kare = 7 başlangıç + 4 vuruş + 18 toparlanma</h2>\n'
    b += '    <div style="display: flex; height: 10px; margin-bottom: 6px"><span style="flex: 7; background: var(--volt-500)"></span><span style="flex: 4; background: var(--stop-500)"></span><span style="flex: 18; background: var(--ink-500)"></span></div>\n'
    b += '    <div style="display: flex; gap: 6px">'
    for i, t in enumerate(durs):
        on = ' is-on' if i == 4 else ''
        col = 'var(--stop-300)' if i == 4 else ('var(--volt-400)' if i < 4 else 'var(--text-muted)')
        b += f'<div class="tl{on}"><img src="/_blob/{T[i]}" alt=""><span style="color: {col}">{t}</span></div>'
    b += '</div>\n  </section>\n'

    # sağ: kare verisi
    fd = [('Başlangıç', '7'), ('Vuruş', '4'), ('Toparlanma', '18'), ('Hasar', '85'), ('Sersemletme', '20'),
          ('Blokta sersem', '15'), ('Donma', '12'), ('İtme', '27')]
    b += '  <section class="ds-panel" style="position: absolute; left: 1428px; top: 272px; width: 428px; height: 720px; min-width: 0; padding: 8px 0; box-sizing: border-box" aria-label="Kare verisi">\n'
    b += '    <h2 class="ds-panel__title" style="padding: 8px 24px 0; font-size: 37.333px">Ağır Yumruk</h2>\n'
    b += '    <p class="cap" style="padding-top: 6px">AYAKTA · <span class="k" style="height: 34px; min-width: 34px; font-size: 24px">I</span> tuşu</p>\n'
    for label, v in fd:
        b += f'    <div class="fd"><span>{label}</span><span class="stp"><button aria-label="{label} azalt">‹</button><b>{v}</b><button aria-label="{label} artır">›</button></span></div>\n'
    b += '    <div class="fd"><span>Blok</span><b>ORTA</b></div>\n'
    b += '    <div class="fd"><span>İptal</span><b>ÖZEL HAREKETE</b></div>\n'
    b += '    <h3 class="cap" style="padding-top: 16px">AVANTAJ (HESAPLANIR)</h3>\n'
    b += '    <div class="fd"><span>Vuruşta</span><b class="okt">+2</b></div>\n'
    b += '    <div class="fd"><span>Blokta</span><b class="bad">−3</b></div>\n'
    b += '  </section>\n'
    # durum çubuğu
    b += f'''  <div style="position: absolute; left: 64px; top: 1012px; display: flex; gap: 16px; align-items: center; font: 400 28px/1 var(--font-pixel); color: var(--text-secondary)">
    <span class="chip" style="display: inline-flex; gap: 8px; align-items: center">{CHECK}<span>3 / 3 kombo gerçek</span></span>
    <span class="chip" style="display: inline-flex; gap: 8px; align-items: center">{WARN}<span>Doku 164 / 128 MB</span></span>
    <span style="color: var(--text-muted)">Kaydedildi · 10:52</span>
  </div>
'''
    b += '  <div class="hints" style="left: auto; right: 64px; bottom: 28px"><span><span class="key">Boşluk</span>Oynat</span><span><span class="key"><i class="ico ico-left"></i><i class="ico ico-right"></i></span>Kare</span><span><span class="key">Ctrl+Z</span>Geri al</span></div>\n'
    write('StudyoDuzenleyici.dc.html', 'Stüdyo · Hareket düzenleyici', b)


# ---------- 20 · Komutlar ve kombolar ----------
def seq_html(items):
    out = []
    for it in items:
        if it in DIRS:
            out.append(arrow(DIRS[it]))
        elif it == '+':
            out.append('<span>+</span>')
        elif it == '→':
            out.append(f'<span style="color: var(--text-muted)">{arrow(0, 26)}</span>')
        else:
            out.append(f'<span class="k">{it}</span>')
    return '<div class="seq">' + ''.join(out) + '</div>'


def komutlar():
    b = header('PEHLİVAN', 'KOMUTLAR VE KOMBOLAR')
    # özel hareketler
    sp = [('Ateş Topu', ['d', 'dr', 'r', '+', 'U', 'I'], 'Mermi · 12. karede çıkar', 'd-ok'),
          ('Ejder Yumruğu', ['r', 'd', 'dr', '+', 'U', 'I'], 'Yükselen yumruk · 1–4. kare dokunulmaz', 'd-ph'),
          ('Hücum Dirseği', ['d', 'dl', 'l', '+', 'J', 'K'], 'İleri kayar · çömelik rakibe de değer', 'd-ph')]
    b += '  <h2 class="cap" style="position: absolute; left: 40px; top: 260px">ÖZEL HAREKETLER · tuşlardan biri yeter</h2>\n'
    for i, (name, s, note, dot) in enumerate(sp):
        y = 300 + i * 196
        b += f'''  <section class="ds-panel card" style="left: 64px; top: {y}px; width: 560px; height: 176px; min-width: 0; padding: 18px 24px; display: flex; flex-direction: column; gap: 14px" aria-label="{name}">
    <div style="display: flex; align-items: center; font: 400 37.333px/1 var(--font-pixel); color: var(--text-primary)"><span class="dot {dot}"></span>{name}</div>
    {seq_html(s)}
    <span style="font: 400 26.667px/1 var(--font-pixel); color: var(--text-muted)">{note}</span>
  </section>
'''
    b += '  <button class="ds-button ds-button--secondary" style="position: absolute; left: 64px; top: 892px; min-width: 0; width: 560px"><span>+ ÖZEL HAREKET</span></button>\n'
    # imza kombolar
    tc = [('Pehlivan Üçlüsü', ['U', '→', 'I', '→', 'J'], 'Hafif Yumruk → Ağır Yumruk → Hafif Tekme'),
          ('Çift Darbe', ['I', '→', 'K'], 'Ağır Yumruk → Ağır Tekme')]
    b += '  <h2 class="cap" style="position: absolute; left: 640px; top: 260px">İMZA KOMBOLAR · her adım temas edince bağlanır</h2>\n'
    for i, (name, s, note) in enumerate(tc):
        y = 300 + i * 196
        b += f'''  <section class="ds-panel card" style="left: 664px; top: {y}px; width: 560px; height: 176px; min-width: 0; padding: 18px 24px; display: flex; flex-direction: column; gap: 14px" aria-label="{name}">
    <div style="display: flex; align-items: center; font: 400 37.333px/1 var(--font-pixel); color: var(--text-primary)"><span class="dot d-ok"></span>{name}</div>
    {seq_html(s)}
    <span style="font: 400 26.667px/1 var(--font-pixel); color: var(--text-muted)">{note}</span>
  </section>
'''
    b += '  <button class="ds-button ds-button--secondary" style="position: absolute; left: 664px; top: 696px; min-width: 0; width: 560px"><span>+ İMZA KOMBO</span></button>\n'
    # kombo listesi + doğrulayıcı
    b += '  <h2 class="cap" style="position: absolute; left: 1240px; top: 260px">KOMBO LİSTESİ · doğrulayıcı her değişiklikte sınar</h2>\n'
    b += '  <section class="ds-panel" style="position: absolute; left: 1264px; top: 300px; width: 592px; height: 692px; min-width: 0; padding: 8px 0; box-sizing: border-box" aria-label="Kombo listesi">\n'
    combos = [('Pehlivan Üçlüsü → Ejder Yumruğu', '4 vuruş', ['U', 'I', 'J', 'r', 'd', 'dr', 'U'], True, ''),
              ('Çift Darbe → Ateş Topu', '3 vuruş', ['I', 'K', 'd', 'dr', 'r', 'I'], True, ''),
              ('Alçak zincir → Hücum Dirseği', '4 vuruş', ['d', 'J', 'J', 'U', 'd', 'dl', 'l', 'J'], True, ''),
              ('Uzaktan tekme → Ateş Topu', '2 vuruş', ['J', 'd', 'dr', 'r', 'U'], False,
               '2. vuruştan önce 3 kare boşluk: rakip blok yapabilir ya da zıplayabilir. Düzeltmek için Hafif Tekme\'nin sersemletmesini 3 kare artır.')]
    for name, hits, s, ok, why in combos:
        icon = CHECK if ok else CROSS
        verdict = '<span class="okt">gerçek kombo · 6 kaçış denemesi kapalı</span>' if ok else '<span class="bad">kaçılabilir</span>'
        sq = ''.join(arrow(DIRS[x], 26) if x in DIRS else f'<span class="k" style="min-width: 34px; height: 34px; font-size: 24px">{x}</span>' for x in s)
        b += f'''    <div style="padding: 14px 24px; border-bottom: 2px solid var(--navy-700); display: flex; flex-direction: column; gap: 10px">
      <div style="display: flex; align-items: center; gap: 12px; font: 400 32px/1 var(--font-pixel); color: var(--text-primary)">{icon}<span style="flex: 1">{name}</span><span style="color: var(--text-muted)">{hits}</span></div>
      <div class="seq" style="gap: 6px">{sq}</div>
      <span style="font: 400 26.667px/1.2 var(--font-pixel)">{verdict}</span>
'''
        if why:
            b += f'      <p style="margin: 0; font: 400 26.667px/1.25 var(--font-pixel); color: var(--gold-300)">{why}</p>\n'
        b += '    </div>\n'
    b += '    <div style="padding: 16px 24px"><button class="ds-button ds-button--secondary" style="min-width: 0; width: 100%"><span>DENE\'DE OYNA, KOMBO OLARAK KAYDET</span></button></div>\n'
    b += '  </section>\n'
    b += '  <div class="hints" style="left: auto; right: 64px; bottom: 28px"><span><span class="key">Enter</span>Düzenle</span><span><span class="key">Del</span>Sil</span><span><span class="key">Esc</span>Geri</span></div>\n'
    write('StudyoKomutlar.dc.html', 'Stüdyo · Komutlar ve kombolar', b)


# ---------- 21 · Dene ----------
def dene():
    b = f'  <img src="{B["dene"]}" alt="Antrenman: pehlivan ağır yumrukla vuruyor, kutular açık" style="position: absolute; inset: 0; width: 1920px; height: 1080px">\n'
    b += '''  <div class="ds-toast ds-toast--success" style="position: absolute; left: 560px; top: 232px; width: 800px"><span class="ds-toast__dot"></span><span>Anında uygulandı: Ağır Yumruk başlangıcı 7 → 6</span></div>
  <section class="ds-panel" style="position: absolute; left: 1424px; top: 232px; width: 456px; min-width: 0; padding: 8px 0 16px; background: var(--navy-950)" aria-label="Stüdyo deneme paneli">
    <span class="ds-ribbon" style="margin: 8px 24px 4px; display: inline-block">STÜDYO · DENE</span>
    <h2 class="cap">SON HAREKET · AĞIR YUMRUK</h2>
    <div class="fd"><span>Başlangıç</span><b>6</b></div>
    <div class="fd"><span>Vuruş / Toparlanma</span><b>4 / 18</b></div>
    <div class="fd"><span>Vuruşta</span><b class="okt">+2</b></div>
    <div class="fd"><span>Blokta</span><b class="bad">−3</b></div>
    <h2 class="cap" style="padding-top: 16px">GÖRÜNÜM</h2>
    <div style="display: flex; gap: 8px; padding: 0 24px; flex-wrap: wrap"><button class="mini is-on">KUTULAR</button><button class="mini">1×</button><button class="mini">½</button><button class="mini is-on">¼</button><button class="mini">KARE KARE</button></div>
    <h2 class="cap" style="padding-top: 16px">SON TUŞ DİZİSİ</h2>
    <div style="padding: 0 24px; display: flex; gap: 8px"><span class="k">I</span><span class="k">K</span><span class="k" style="background: var(--navy-600)">↓↘→ I</span></div>
    <div style="padding: 16px 24px 0; display: flex; flex-direction: column; gap: 12px">
      <button class="ds-button ds-button--secondary" style="min-width: 0"><span>KOMBO OLARAK EKLE</span></button>
      <button class="ds-button" style="min-width: 0"><span>STÜDYO'YA DÖN</span></button>
    </div>
  </section>
'''
    write('StudyoDene.dc.html', 'Stüdyo · Dene', b, bg=False)


# ---------- 22 · Videodan ekle ----------
def video():
    b = header('PEHLİVAN', 'VİDEODAN EKLE')
    b += '''  <section class="card" style="left: 64px; top: 260px; width: 1180px; height: 160px; border: 4px dashed var(--ember-500); background: rgba(10,14,30,.6); display: flex; align-items: center; gap: 32px; padding: 0 40px" aria-label="Video bırakma alanı">
    <svg viewBox="0 0 24 24" width="80" height="80" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4" fill="none" stroke="var(--ember-400)" stroke-width="2"/></svg>
    <div><p style="margin: 0; font: 400 40px/1.1 var(--font-pixel); color: var(--text-primary)">Canva videolarını buraya sürükle</p>
    <p style="margin: 8px 0 0; font: 400 28px/1.1 var(--font-pixel); color: var(--text-muted)">MP4 · yeşil fon · sabit kamera · 16:9 · birden çok video olur</p></div>
  </section>
  <h2 class="cap" style="position: absolute; left: 40px; top: 444px">BULUNAN ÇEKİMLER · 4 · her çekimi bir harekete ver</h2>
'''
    shots = [(B['g_yuru'], 'Çekim 1 · 0,6 sn', 'Yürü ileri', 'YERİNE KOYAR', 'var(--gold-300)'),
             (B['g_tekme'], 'Çekim 2 · 0,9 sn', 'Ağır Tekme', 'YERİNE KOYAR', 'var(--gold-300)'),
             (B['g_ozel'], 'Çekim 3 · 1,4 sn', 'Ateş Topu', 'YERİNE KOYAR', 'var(--gold-300)'),
             (B['g_darbe'], 'Çekim 4 · 0,7 sn', 'Seç…', 'ATANMADI', 'var(--text-muted)')]
    for i, (img, name, target, st, col) in enumerate(shots):
        x = 64 + i * 300
        b += f'''  <section class="ds-panel card" style="left: {x}px; top: 484px; width: 280px; height: 340px; min-width: 0; padding: 0" aria-label="{name}">
    <img src="{img}" alt="" style="width: 280px; height: 192px; object-fit: cover; display: block">
    <div style="padding: 12px 16px; display: flex; flex-direction: column; gap: 10px; font: 400 28px/1 var(--font-pixel)">
      <span style="color: var(--text-secondary)">{name}</span>
      <button class="mini" style="justify-content: space-between; width: 100%"><span class="arr">‹</span><span style="color: var(--text-primary)">{target}</span><span class="arr">›</span></button>
      <span style="color: {col}; font-size: 24px">{st}</span>
    </div>
  </section>
'''
    b += '''  <section style="position: absolute; left: 64px; top: 852px; width: 1180px" aria-label="İşlem durumu">
    <div style="display: flex; justify-content: space-between; font: 400 30px/1 var(--font-pixel); color: var(--text-secondary); margin-bottom: 10px"><span>Ekran kartında işleniyor · 142 / 211 kare</span><span>3 sn kaldı</span></div>
    <div class="bar" style="height: 18px"><i style="width: 67%; background: var(--ember-500)"></i></div>
    <div style="display: flex; gap: 16px; margin-top: 20px"><button class="ds-button" style="min-width: 0"><span>HAREKETLERE EKLE (3)</span></button><button class="ds-button ds-button--secondary" style="min-width: 0"><span>VAZGEÇ</span></button></div>
  </section>
'''
    b += f'''  <section class="ds-panel" style="position: absolute; left: 1276px; top: 260px; width: 580px; height: 732px; min-width: 0; padding: 16px 0; box-sizing: border-box" aria-label="İşleme ayarları">
    <h2 class="ds-panel__title" style="padding: 0 24px; font-size: 37.333px">İşleme · Çekim 2</h2>
    <div style="display: flex; gap: 16px; padding: 12px 24px">
      <figure style="margin: 0; flex: 1"><img src="{B['g_tekme']}" alt="İşlenmeden önce: yeşil fonlu kare" style="width: 100%; height: 250px; object-fit: cover; display: block"><figcaption class="cap" style="padding: 8px 0 0">ÖNCE</figcaption></figure>
      <figure style="margin: 0; flex: 1"><div class="chk" style="height: 250px; display: flex; justify-content: center; align-items: flex-end"><img src="{B['tekme_ok']}" alt="İşlendikten sonra: şeffaf fonlu, dış hatlı kare" style="height: 240px"></div><figcaption class="cap" style="padding: 8px 0 0">SONRA</figcaption></figure>
    </div>
    <div class="fd"><span>Yeşil fon</span><b>OTOMATİK</b></div>
    <div class="fd"><span>Yer gölgesi</span><b class="okt">TEMİZLENDİ</b></div>
    <div class="fd"><span>Dış hat</span><span class="stp"><button aria-label="Dış hat incelt">‹</button><b>2 px</b><button aria-label="Dış hat kalınlaştır">›</button></span></div>
    <div class="fd"><span>Kıspet maskesi</span><b class="okt">VAR</b></div>
    <div class="fd"><span>Vuruş karesi</span><b>ÖNERİLDİ · 10</b></div>
    <div class="fd"><span>Kare sayısı</span><b>24 → 16</b></div>
  </section>
'''
    b += '  <div class="hints" style="left: auto; right: 64px; bottom: 28px"><span><span class="key"><i class="ico ico-left"></i><i class="ico ico-right"></i></span>Çekim</span><span><span class="key">Enter</span>Hareket seç</span><span><span class="key">Esc</span>Geri</span></div>\n'
    write('StudyoVideo.dc.html', 'Stüdyo · Videodan ekle', b)


# ---------- 23 · Yayınla ----------
def yayinla():
    b = header('PEHLİVAN', 'SÜRÜMLER')
    b += '  <div style="position: absolute; inset: 0; background: rgba(4,6,16,.6)"></div>\n'
    items = [(CHECK, 'Kare verisi geçerli', '15 saldırı, 3 özel hareket, 2 imza kombo', ''),
             (CHECK, 'Kombolar gerçek', '3 / 3 kombo oturuyor, kaçış yok', ''),
             (CHECK, 'Çizim dosyaları tamam', '211 kare · 3 sayfa', ''),
             (WARN, 'Hareket şablonu eksik', '25 hareket yer tutucuyla çiziliyor', 'EKSİKLERİ GÖR'),
             (WARN, 'Doku belleği yüksek', '164 MB · sınır 128 MB · sıkıştırma videodan ekleme adımında gelir', '')]
    b += '  <section class="ds-panel ds-panel--raised" style="position: absolute; left: 240px; top: 150px; width: 1440px; height: 800px; min-width: 0; padding: 32px 40px; box-sizing: border-box" aria-label="Yayınla">\n'
    b += '    <h2 class="ds-panel__title" style="font-size: 48px; margin: 0 0 8px">Yayınla · Pehlivan sürüm 2</h2>\n'
    b += '    <p style="margin: 0 0 24px; font: 400 30px/1.2 var(--font-pixel); color: var(--text-secondary)">Yayınlanan sürüm herkesin oyununda açılır. Önceki sürüme tek dokunuşla dönülür.</p>\n'
    b += '    <div style="display: flex; gap: 48px">\n      <div style="flex: 1.2; display: flex; flex-direction: column; gap: 6px">\n        <h3 class="cap" style="padding: 0 0 6px">DENETİM</h3>\n'
    for ic, t, d, act in items:
        a = f'<button class="mini" style="margin-left: auto">{act}</button>' if act else ''
        b += f'''        <div style="display: flex; gap: 16px; align-items: center; padding: 12px 0; border-bottom: 2px solid var(--navy-700)">{ic}<div><div style="font: 400 34px/1 var(--font-pixel); color: var(--text-primary)">{t}</div><div style="font: 400 26.667px/1.2 var(--font-pixel); color: var(--text-muted); margin-top: 6px">{d}</div></div>{a}</div>
'''
    b += '''        <div style="display: flex; gap: 16px; margin-top: 24px; align-items: center">
          <button class="ds-button" disabled style="min-width: 0; opacity: .45"><span>YAYINLA</span></button>
          <button class="ds-button ds-button--secondary" style="min-width: 0"><span>TASLAĞI DENE (YALNIZ SEN)</span></button>
        </div>
        <p style="margin: 8px 0 0; font: 400 26.667px/1.2 var(--font-pixel); color: var(--gold-300)">Yayın için 1 madde kaldı: eksik hareketler.</p>
      </div>
      <div style="flex: 1; display: flex; flex-direction: column; gap: 6px">
        <h3 class="cap" style="padding: 0 0 6px">SÜRÜMLER</h3>
        <div style="padding: 16px 20px; background: var(--navy-800); box-shadow: inset 0 0 0 2px var(--ember-500)"><div style="display: flex; justify-content: space-between; font: 400 34px/1 var(--font-pixel); color: var(--text-primary)"><span>Sürüm 2</span><span class="chip">TASLAK</span></div><div style="font: 400 26.667px/1.2 var(--font-pixel); color: var(--text-muted); margin-top: 8px">şimdi · 11 hareket · ağır yumruk başlangıcı 7 → 6</div></div>
        <div style="padding: 16px 20px; background: var(--navy-800); box-shadow: inset 0 0 0 2px var(--navy-600)"><div style="display: flex; justify-content: space-between; font: 400 34px/1 var(--font-pixel); color: var(--text-primary)"><span>Sürüm 1</span><span class="chip" style="color: var(--go-300)">OYUNDA</span></div><div style="font: 400 26.667px/1.2 var(--font-pixel); color: var(--text-muted); margin-top: 8px">1 Aralık · 11 hareket</div></div>
        <p style="margin: 12px 0 0; font: 400 26.667px/1.25 var(--font-pixel); color: var(--text-muted)">Yeni sürüm yayınlanınca eskisinin yanında GERİ AL çıkar.</p>
      </div>
    </div>
    <button class="mini" aria-label="Kapat" style="position: absolute; right: 24px; top: 24px">ESC · KAPAT</button>
  </section>
'''
    write('StudyoYayinla.dc.html', 'Stüdyo · Yayınla', b)


os.makedirs(ROOT, exist_ok=True)
karakterler(); duzenleyici(); komutlar(); dene(); video(); yayinla()

# tuval dizini: yeni sıra (y = 6000), başlık notu
idx = json.load(open('/tmp/claude-tool-results/ce5eb287-33fc-5faf-ab0b-82307f5a59a4/mcp-claude-artifacts-blob-1796110922926-nrjdh8-b4d32a33.json'))
new = [('StudyoKarakterler.dc.html', '18 · Stüdyo · Karakterler'), ('StudyoDuzenleyici.dc.html', '19 · Stüdyo · Hareket düzenleyici'),
       ('StudyoKomutlar.dc.html', '20 · Stüdyo · Komutlar ve kombolar'), ('StudyoDene.dc.html', '21 · Stüdyo · Dene'),
       ('StudyoVideo.dc.html', '22 · Stüdyo · Videodan ekle'), ('StudyoYayinla.dc.html', '23 · Stüdyo · Yayınla')]
for i, (f, t) in enumerate(new):
    idx['boards'][f] = {'x': i * 2000, 'y': 6000, 'w': 1920, 'h': 1080, 'title': t}
    if f not in idx['order']:
        idx['order'].append(f)
idx['notes']['t-studyo'] = {'x': 0, 'y': 5740, 'text': 'Karakter Stüdyosu (yalnız Emir)', 'kind': 'title1', 'maxW': 11920}
json.dump(idx, open(os.path.join(ROOT, 'canvas.json'), 'w'), ensure_ascii=False, indent=1)
print('ok')
