# Kokpit

Kokpit, Herdr masaüstü uygulamasına bir çalışma düzeni ekler. Başlamadan önce Herdr 0.1.21 veya üstünü ve Node.js 20 veya üstünü kur. [Herdr’ı indir](https://herdr.dev/download/) · [Node.js’i indir](https://nodejs.org/en/download)

## Kur

1. Herdr’ı bir kez aç.
2. GitHub’da projenin sayfasından **Code → Download ZIP** seç ve ZIP’i aç. Git kullanıyorsan **Code** menüsündeki adresi kopyalayıp `git clone` komutuyla indir.
3. Mac’te Terminal’i aç, `cd` yazıp bir boşluk bırak, Finder’dan klasörü Terminal’e sürükle ve Enter’a bas. Windows’ta Dosya Gezgini’nde klasöre gir, adres çubuğuna `powershell` yaz ve Enter’a bas.
4. Açılan pencerede kendi sistemine uygun komutu çalıştır.

| İşlem | macOS ve Linux | Windows |
| --- | --- | --- |
| Kur | `sh ./kurulum/kur.sh` | `powershell -NoProfile -ExecutionPolicy Bypass -File .\kurulum\kur.ps1` |
| Kaldır | `sh ./kurulum/kaldir.sh` | `powershell -NoProfile -ExecutionPolicy Bypass -File .\kurulum\kaldir.ps1` |

Kokpit görünmüyorsa Herdr penceresinde Mac’te `Cmd+Shift+L`, Windows ve Linux’ta `Ctrl+Shift+L` ile düzenler arasında Kokpit’e gel. Claude kotasını göstermek istersen kurulum komutunun sonuna `--claude-kota` ekle.

## Güncelle ve kaldır

Güncellemek için yeni sürümü indirip kurulum komutunu tekrar çalıştır. Kaldırmak için tablodaki komutu kullan. Herdr açıksa kaldırıcı önceki düzeni geri seçer. Kullanıcı tarafından değiştirilmiş dosyalar yerinde kalır. Yedekler Herdr’ın ayar klasöründeki `.kokpit-yedekler` klasöründedir.

## Sorun çözme

- Komut bulunamıyorsa Herdr ve Node.js’in kurulu olduğunu denetle ve yeni bir terminal aç.
- Claude, kendi ortamında `node` komutunu bulamazsa kota görünmez. Node’u güncelledikten sonra kurulumu yeniden çalıştır.
- Kurulum yarıda kaldıysa aynı komutu tekrar çalıştır. Yapılacakları önceden görmek için komutun sonuna `--deneme` ekle.
- Herdr varsayılan olarak kullanıcı klasöründeki `.config/herdr-app` ayarlarını kullanır. Özel bir klasör kullanıyorsan Herdr ve kurulum için aynı `HERDR_APP_HOME` değerini kullan. [Herdr ayar klasörü belgesi](https://github.com/herdrdev/herdr-app/blob/master/docs/security.md)
