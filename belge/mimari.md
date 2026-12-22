# Kokpit mimarisi

Herdr uygulaması (0.1.21) için bir düzen ve tek bir mod. Herdr kaynağı değişmez. Hedef Mac ve Windows.

## Kesin kurallar
- Modlar gpui-kit JavaScript'idir: HTML, CSS, webview, Node API'si, `setTimeout` yok. Rehber: `~/.config/herdr-app/AGENTS.md`; tipler: aynı klasörde `herdr.d.ts`, `gpui-kit.d.ts`. Emin olmadığın çağrıyı tip dosyasında ara.
- Modlar birbirinden kod alamaz. Bu yüzden her şey `paket/mods/kokpit/` içindedir. `main.js`, düzenin verdiği `props.parca` değerine göre parçayı seçer.
- Parça sınıfı: `constructor(view, props)`, `init(cx)`, `render(cx)`, isteğe bağlı `async close(cx)`. Yeniden çizim: `cx.notify()`. `cx` saklanmaz.
- Animasyon yerleşik yollarla (`.transition`, `.loop`, `.frames`). Animasyon için zamanlayıcı yok.
- `init` içinde yan etki varsa `checking()` ile koru.
- Renkler yalnızca `theme()` ve `ortak/tema.js` üzerinden. Boşluklar 4'ün katı.
- Her bölümün dört hali var: yükleniyor, boş, hata, dolu. Hata metni ne olduğunu ve ne yapılacağını söyler.
- Arayüz metni kısa, sade Türkçe. Kod adları ASCII Türkçe.
- Günlük Herdr'a (`~/.config/herdr-app`), `~/.claude` ve `~/.codex` ayarlarına YAZMA. Deneme yalnızca `scripts/deneme.sh` ile yapılır.
- Gerekmeyen bağımlılık, soyutlama ve özellik ekleme.

## Klasörler
- `paket/layouts/kokpit.json` düzen
- `paket/mods/kokpit/main.js` parça seçici
- `.../ekranlar/*.js` ekranlar (menu, ust, genel, gorevler, yan, kullanim, ofis)
- `.../ortak/*.js` gpui kullanan ortak parçalar ve veri erişimi
- `.../cekirdek/*.js` saf mantık: ne gpui ne Node içe aktarır, hem modda hem Node'da çalışır
- `.../araclar/*.mjs` Node ile çalışan komutlar (`pano.mjs`, `kota.mjs`, `claude-durum.mjs`)
- `testler/*.test.js` `node --test`
- `belge/prototip.html` onaylı tasarım; görünüm ve davranışın kaynağı

## Paylaşılan durum (`shared` / `setShared`)
- `kokpit.ekran`: `genel | gorevler | terminal | kullanim | ofis`
- `kokpit.proje`: seçili projenin mutlak klasör yolu veya `null` (tüm projeler)
- `kokpit.projeler`: elle eklenen proje klasörleri `[yol]`

Proje = klasör. Liste: `spaces()` klasörleri ile `kokpit.projeler` birleşimi.

## Pano dosyası: `<proje>/.herdr/pano.json`
```json
{ "surum": 1, "sonNo": 2,
  "gorevler": [ { "no": 1, "ad": "…", "asama": "plan", "yazan": { "arac": "claude", "model": "sonnet" },
    "denetleyen": { "arac": "codex", "model": "gpt-6.2-sol" }, "yazanAjan": "t12", "denetleyenAjan": null,
    "bagimli": [2], "olcut": [ { "ad": "Testler geçiyor", "tamam": false } ], "soru": null,
    "oncekiAsama": null, "olusma": 1766360000000, "degisme": 1766360000000 } ] }
```
- `asama`: `plan | yapiliyor | denetim | bekliyor | bitti`. Ekranda: Plan, Yapılıyor, Denetim, Seni bekliyor, Bitti.
- `arac`: `claude | codex | agy`. `yazanAjan` / `denetleyenAjan`: `hc` terminal adresi (`agents()` içindeki `address`) veya `null`.
- `soru`: `null` veya `{ "metin": "…", "secenekler": ["…"], "zaman": ms, "ajan": "t12" }`. `ajan` soruyu soranın `HC_TERMINAL_ID`'sidir, yoksa `null`; eski kayıtlarda alan hiç olmayabilir.
- Uygulama panoyu kendisi yazmaz: tek yazıcı `pano.mjs`'tir (`islem`, `geri-al`; kilit altında). Geri alma kayıtları `~/.kokpit/geri/<işlem kimliği>.json` (pano yolu, sonuç özeti, önceki metin; proje başına en çok 20); `geri-al <kimlik>` yol ve özet eşleşmezse reddeder, `yanitlaSoru` kayıt yazmaz.
- Bilinmeyen alanlar korunur. Bozuk dosya asla üzerine yazılmaz.

## Kota çıktısı (`araclar/kota.mjs`)
```json
{ "okundu": 1766360000000, "araclar": [ { "id": "claude", "ad": "Claude", "durum": "tamam", "mesaj": null, "veriZamani": 1766360000000,
  "pencereler": [ { "id": "5saat", "yuzde": 41, "pencereDk": 300, "yenilenme": 1766366000000 }, { "id": "hafta", "yuzde": 63, "pencereDk": 10080, "yenilenme": 1766700000000 } ] } ] }
```
- `durum`: `tamam | veri-yok | hata`. `yuzde` kullanılan orandır (0-100). Zamanlar epoch ms, bilinmiyorsa `null`.

- `line_height(n)` çıplak sayıda ÇARPANDIR; piksel için `line_height("16px")` yaz.

- Denemelerde sembolik bağ üzerinden dosya yazma; sahte program gerekiyorsa yeni boş bir klasörde yeni dosya oluştur. Gerçek program yollarına asla yazma.
