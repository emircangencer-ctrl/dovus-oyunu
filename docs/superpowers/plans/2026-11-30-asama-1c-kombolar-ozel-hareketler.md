# Aşama 1c — kombolar ve özel hareketler: uygulama planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Komut ayırıcı, özel hareketler (mermi, ejder yumruğu, hücum), iptal merdiveni, imza kombolar, adalet kuralları,
kombo doğrulayıcı ve Antrenman göstergesi; kukla bunların örneğini taşır.

**Architecture:** Kurallar `@dovus/fight` içinde saf ve tam sayı; karaktere özgü her şey `FighterDef` verisinde. Yeni durum
alanları özete girer (rollback, determinizm). Çizim yalnız okur (mermi, Antrenman bilgisi).

**Tech Stack:** TypeScript, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-28-kombo-sistemi-design.md` (Bölüm 5.1–5.4, 5.6–5.9, 6, 7). Emir 2026-11-30:
"bana olabildiğince az şey sor ve en yüksek performansı hedefle" — kararlar Claude'un, Emir'e sonuç ve deneme adımları.

## Global Constraints

- Simülasyon: yalnız tam sayı, saat ve dış rastgelelik yok; her yeni alan `hashState`'e girer.
- İptal penceresi: temas karesinden aktif karelerin bitişine + 2 kare; donmada basılan tuş saklanır.
- Hasar azalması: 1. ve 2. vuruş %100, sonra her vuruşta %10 az, en az %30 (mevcut).
- Kombo süresi: 180 kareye kadar tam sersemletme; 180–360 arası kademeli kısalır; 360'tan sonra 1 kare.
- Hava puanı sınırı 3; yalnız "havaya kaldıran" vuruşlar rakibi vurulabilir havada bırakır.
- Kombo kırıcı yok. Süper, güç, blok iptali, fırlatma, Modern kontroller: 1d.
- Kullanıcıya görünen metin Türkçe.

## Review Focus

1. Ters yöne bakarken (rakip solda) komutlar aynalanır: ↓↘→ her zaman "rakibe doğru".
2. Donma (hitstop) sırasında girilen komut + tuş donma bitince özel harekete dönüşür.
3. Mermi ekran dışına çıkınca ya da karşı mermiyle çarpışınca kaybolur; aynı anda tek mermi.
4. Antrenman'da can dolması kombo sırasında olmaz; ARA göstergesi gerçek komboda görünmez.
5. Rastgele 10.000 maçta determinizm ve geri sarma tutarlılığı (yeni alanlarla).

---

### Task 1: Komut ayırıcı (`motion.ts`)
Yön geçmişi (son 8 değişim, `zaman*16 + yön`), donmada ilerlemeyen oyun saati, `matchMotion`. Birim testleri: ↓↘→, ↓↙←,
→↓↘ (ve ↘↓↘ kısayolu), çapraz atlama hoşgörüsü, zaman aşımı, ters yön, öncelik (→↓↘ önce).

### Task 2: Veri ve durum alanları
`AttackDef`: `kind`, `cancels`, `move`, `invuln`, `launch`, `juggle`, `chip`, `projectile`. `FighterDef`: `specials`,
`targetCombos`, `combos`. `Fighter`: `hist`, `tcMask`, `tcStep`, `comboT`, `jug`, `adv`, `gap`, `freeAt`.
`FightState`: `clock`, `projectiles`. Özet güncellenir.

### Task 3: Özel hareketler ve iptal merdiveni
Serbest durumdan özel hareket; saldırıdan iptal: özel > imza adımı > zincir/ağır. Birim testleri: merdivenin her satırı
(isabet ve blok), boşa giden vuruş iptal edilmez, pencere dışı iptal yok, imza kombo sırası, yanlış sırada bağlanmaz.

### Task 4: Hareketli, dokunulmaz, kaldıran vuruşlar; mermi; adalet
Hücum ileri kayar; ejder yumruğunun ilk kareleri dokunulmaz; kaldıran vuruş + hava puanı; blok hasarı; kombo süresiyle
sersemletme kısalması; mermi (doğma, ilerleme, isabet/blok, çarpışma, sahne dışı). Birim testleri her biri için.

### Task 5: Kukla verisi ve kombo doğrulayıcı
3 özel hareket, 2 imza kombo, kombo listesi. Doğrulayıcı: kusursuz zamanlamalı oynatıcı; ilk isabetten sonraki her karede
savunan blok / alçak blok / zıplama / geri sıçrama / vuruş / ejder yumruğu dener; hiçbiri kaçamazsa kombo gerçek.

### Task 6: Antrenman göstergesi ve çizim
Avantaj (+/− kare) ve "ARA: n kare" (simülasyonda hesaplanır, HUD'da gösterilir); mermi ve özel hareketlerin çizimi.
e2e: Antrenman'da imza kombo ve sayaç.

### Task 7: Doğrulama ve teslim
Altın özetler, geri sarma, tüm testler, CI, yayın; Emir'e komutlar ve deneme adımları.
