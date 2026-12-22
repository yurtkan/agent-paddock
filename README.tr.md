# Agent Paddock

[Herdr](https://herdr.dev) için proje panosu: ajan akışı, kullanım sınırları, terminal ve ofis görünümü.

> Resmî değildir; Herdr, Anthropic, OpenAI ya da Google ile bağlantısı yoktur.

[English](README.md) (ayrıntılar: değişen dosyalar, yedekler, veri akışı, sınırlamalar)

Gerekenler: Herdr 0.1.21+, Node.js 20+, Git. macOS'ta geliştirildi; **Windows ve Linux'ta denenmedi**.

| | macOS ve Linux | Windows |
| --- | --- | --- |
| Kur | `sh ./install.sh` | `powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1` |
| Kaldır | `sh ./uninstall.sh` | `powershell -NoProfile -ExecutionPolicy Bypass -File .\uninstall.ps1` |

`--dry-run` hiçbir şey yazmadan yapılacakları gösterir. `--claude-usage` Claude kotasını da kurar. Yalnız size ait ya da sizin değiştirdiğiniz dosyalar yedeklenir; yedekler Herdr ayar klasöründeki `.agent-paddock-yedekler/` içindedir.

Geliştirme: testler (`npm test`) Node.js 22.15+ ister; uygulama için 20+ yeterlidir.

Arayüz varsayılan olarak İngilizcedir; Türkçe: Paddock settings → General → Language / Dil.

## Lisans

[PolyForm Noncommercial 1.0.0](LICENSE). Üçüncü taraf malzemeler [THIRD_PARTY.md](THIRD_PARTY.md) dosyasında.
