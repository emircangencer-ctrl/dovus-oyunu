# Ekran tasarımları (Claude Design)

Onaylı ekran tasarımlarının kanonik hâli Emir'in Claude hesabındaki tasarım tuvalidir:

- **SysKO — Ekran Tasarımları** (23 çalışma yüzeyi, 1920×1080): https://claude.ai/code/artifact/fd64fddd-301a-40a5-9f2c-d686bf22e2b7
- Tasarım sistemi (renkler, yazı, bileşenler): https://claude.ai/artifact/8DV46x9KQq4fch4AevUMft
- İlk onaylı 16 ekran (kale teması, 25 Kasım 2026): https://claude.ai/artifact/YHqLwH6gqvpjpvcJ7Ezb4A
- Tasarım dokümanı (kanonik): https://claude.ai/artifact/YZySHevHDL6XFd8txZquhE (depo kopyası `docs/superpowers/specs/`)

`ekranlar/` klasörü tuvalin 24 Aralık 2026 tarihli kaynak kopyasıdır. Dosyalar `/_blob/<kimlik>` adresli görselleri ve
stilleri tuvalin kendi deposundan yükler; bu yüzden depodan doğrudan açılınca stilsiz görünür. Yerleşimi, metinleri,
piksel konumlarını ve sınıfları okumak için yeterlidir. Görmek için tuval bağlantısını aç; oturumda `claude-artifacts`
araçları varsa `read_file` / `list_assets` / `read_asset` ile tuvalin kendisi okunur.

| No | Dosya | Ekran | Durum (24 Aralık 2026) |
| -- | ----- | ----- | ----- |
| 01 | `Main.dc.html` | Açılış (yükleniyor) | henüz yok |
| 02 | `Baslik.dc.html` | Başlık | yapıldı |
| 03 | `AnaMenu.dc.html` | Ana menü | yapıldı |
| 04 | `KarakterSecimi.dc.html` | Karakter seçimi | Aşama 1d |
| 05 | `SahneSecimi.dc.html` | Sahne seçimi | Aşama 1d |
| 06 | `VS.dc.html` | VS | Aşama 1d |
| 07 | `Dovus.dc.html` | Dövüş HUD | yapıldı |
| 08 | `Antrenman.dc.html` | Antrenman HUD | yapıldı |
| 09 | `Duraklatma.dc.html` | Duraklatma | yapıldı |
| 10 | `RauntSonu.dc.html` | Raunt sonu | kısmen (raunt duyuruları var) |
| 11 | `Sonuc.dc.html` | Maç sonucu | kısmen (yerel maç sonu menüsü; puanlar Aşama 3) |
| 12 | `IlkGiris.dc.html` | Davetle ilk giriş | Aşama 3 |
| 13 | `Lobi.dc.html` | Online lobi | Aşama 2 |
| 14 | `Turnuva.dc.html` | Turnuva ağacı | Aşama 3 |
| 15 | `Profil.dc.html` | Profil ve sıralama | Aşama 3 |
| 16 | `Ayarlar.dc.html` | Ayarlar | Aşama 1d |
| 17 | `Studyo.dc.html` | Karakter Stüdyosu (kaba ilk taslak) | yerini 18–23 aldı |
| 18 | `StudyoKarakterler.dc.html` | Stüdyo · Karakterler | yapıldı (S2a) |
| 19 | `StudyoDuzenleyici.dc.html` | Stüdyo · Hareket düzenleyici | yapıldı (S2a) |
| 20 | `StudyoKomutlar.dc.html` | Stüdyo · Komutlar ve kombolar | yapıldı (S2b) |
| 21 | `StudyoDene.dc.html` | Stüdyo · Dene | yapıldı (S2b) |
| 22 | `StudyoVideo.dc.html` | Stüdyo · Videodan ekle | yapıldı (S3) |
| 23 | `StudyoYayinla.dc.html` | Stüdyo · Yayınla | S4 |

`canvas.json` tuvaldeki yerleşimdir. `ds/dovus-ui/tokens.json` tasarım sisteminin kopyasıdır (oyunun kullandığı
`apps/game/src/ui/tokens.json`). `tools/tasarim/studyo_kanvas.py` 18–23 numaralı Stüdyo yüzeylerini üreten betiktir;
içindeki yollar o oturuma özeldir, yeniden kullanmadan önce düzelt.

Kural: yeni bir ekran ya da büyük görünüm değişikliği önce bu tuvalde tasarlanır, Emir'e gösterilir, onaydan sonra kodlanır.
