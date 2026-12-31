<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
  <img src="docs/logo-light.svg" alt="Agent Paddock" width="720">
</picture>

**[Herdr](https://herdr.dev) için kendi arayüzüm: bütün projeler, ajanlar, görevler ve kullanım sınırları tek pencerede.**

[English](README.md) · [Kurulum](#kurulum-ve-kaldırma) · [Mimari (İngilizce)](docs/architecture.md)

</div>

![Genel bakış: yanıt bekleyen iki ajan, ajan akışı, projeler ve kullanım](docs/screenshots/overview.png)

## Neden var

Aynı anda birkaç kodlama ajanı çalıştırıyorum: biri planlıyor, diğerleri yazıyor, bir başkası denetliyor. Herdr her birine bir terminal veriyor. Eksik olan, terminallerin üstündeki görünümdü: kim ne üzerinde çalışıyor, kim beni bekliyor, sınırlarımın ne kadarı kaldı.

Agent Paddock, tam olarak bunun için, tamamen kendi iş akışıma göre geliştirdiğim Herdr arayüzü. Bir ürün değil, kişisel bir proje. Kullanabilir, kopyalayabilir, parçalarını alabilirsiniz; ama varsayılanları ve öncelikleri benim çalışma biçimime göre.

> Resmî değildir; Herdr, Anthropic, OpenAI ya da Google ile bağlantısı yoktur.

## Nasıl çalışıyorum

1. **Plan.** Görev ekler, yazanı ve denetleyeni araç ve modeliyle seçerim: Claude Code, Codex ya da Antigravity. Göreve kabul ölçütü ve önkoşul eklenebilir.
2. **Başlatma.** Yazan ajan bir Herdr terminalinde açılır; görevi, ölçütleri, proje talimatını ve panoyu güncelleme komutlarını alır.
3. **Yanıt.** Karar gerekince ajan kart üzerinden sorar. Genel bakış, Görevler, Terminal ya da Ofis'ten seçenek seçer veya yanıt yazarım.
4. **Denetim.** Yazan kartı Denetim'e taşır, işi farklı bir ajan denetler.
5. **Onay.** Denetim geçince denetleyen onayımı ister. Onaylar ya da geri gönderirim.

Ajanlar kartlarını küçük bir komutla ([`board.mjs`](agent-paddock/mods/agent-paddock/tools/board.mjs)) kendileri taşır. Ben de sürükleyebilirim.

## Ekranlar

| Ekran | Ne gösterir |
| --- | --- |
| **Genel bakış** | Önce beni bekleyen sorular; altında yönetici, yazan ve denetleyen akışı ve proje kartları. |
| **Görevler** | Tek proje ya da hepsi için pano: Plan, Yapılıyor, Denetim, Seni bekliyor, Bitti. Ajan başlatma, sürdürme, devretme ve geri alma. |
| **Terminal** | Sekmeli ve bölünebilen gerçek Herdr terminalleri; yanında kullanım ve açık ajanlar. |
| **Kullanım** | Claude Code, Codex ve Antigravity sınırları, haftalık tahmin, son yedi günde biten görevler. |
| **Ofis** | Aynı bilginin piksel ofis hâli: çalışan masasında, denetleyen denetim odasında, beni bekleyen bankoda. |

| Görevler | Terminal |
| --- | --- |
| ![Görevler](docs/screenshots/tasks.png) | ![Terminal](docs/screenshots/terminal.png) |
| **Kullanım** | **Ofis** |
| ![Kullanım](docs/screenshots/usage.png) | ![Ofis](docs/screenshots/office.png) |
| **Tema** | **Ayarlar** |
| ![Tema](docs/screenshots/theme.png) | ![Ayarlar](docs/screenshots/settings.png) |

Ayrıca: **Ara ve git** (macOS'ta `Cmd+K`, Windows ve Linux'ta `Ctrl+Shift+K`), ekrandan ayrılmadan yanıt verilen bildirim kartları, klasörden ya da GitHub'dan yeni proje, proje başına varsayılan yazan, denetleyen, ajan dili ve talimat. Görünüm tarafında beş koyu tema, vurgu rengi, ayarlanabilir cam efekti ve dört arka plan seçeneği var.

## Gerekenler

- En az bir kez açılmış [Herdr](https://herdr.dev/download/) 0.1.21 veya üstü
- `PATH` üzerinde [Node.js](https://nodejs.org/en/download) 20 veya üstü
- Git
- İsteğe bağlı: Claude Code, Codex CLI, Antigravity CLI (`agy`)

macOS'ta geliştirildi ve denendi. **Windows ve Linux'ta uygulama henüz çalıştırılmadı.**

## Kurulum ve kaldırma

Depoyu indirin ya da klonlayın, klasöründe bir terminal açıp çalıştırın:

| | macOS ve Linux | Windows (PowerShell) |
| --- | --- | --- |
| Kur | `sh ./install.sh` | `powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1` |
| Kaldır | `sh ./uninstall.sh` | `powershell -NoProfile -ExecutionPolicy Bypass -File .\uninstall.ps1` |

- `--dry-run` hiçbir şey yazmadan yapılacakları gösterir.
- `--claude-usage` (yalnız kurulumda) Claude Code kotasını da gösterir; bunun için `~/.claude/settings.json` içindeki `statusLine` ayarlanır. Kendi durum satırınız varsa ona dokunulmaz ve kota kurulmaz.
- Güncellemek için yeni sürümü alıp kurulum komutunu tekrar çalıştırın.

Düzen görünmezse Herdr'da `Cmd+Shift+L` (macOS) ya da `Ctrl+Shift+L` ile Agent Paddock'u seçin. Yalnız size ait ya da sizin değiştirdiğiniz dosyalar yedeklenir; yedekler Herdr ayar klasöründeki `.agent-paddock-backups/` içindedir. Değişen dosyaların tam listesi [İngilizce README'de](README.md#what-gets-changed).

## Herdr galerisi

[Agent Paddock tarifi](agent-paddock/RECIPE.md), arayüzü, nasıl yeniden oluşturulacağını ve varsayımlarını açıklar. `agent-paddock/` klasörü, [Herdr örneklerindeki](https://github.com/herdrdev/herdr-layout-examples) gibi `RECIPE.md`, `preview.png`, `layouts/` ve `mods/` içerir.

Kurucu kısayolları birleştirir ve isteğe bağlı Claude kullanımını ayarlar. Elle kurulum için örneğin `layouts/` ve `mods/` klasörlerini Herdr ayar klasörüne kopyalayın; `mods/agent-paddock/keys.json` içindeki kısayolları kendi `keys.json` dosyanızla birleştirin.

Herkese açık deponun `herdr-layout` GitHub konusu, [Herdr galerisinde](https://herdr.dev/gallery/) keşfedilmesini sağlar. Galerinin yenilenmesini Herdr yönetir; konu eklenince anında listelenmesi garanti değildir.

## Kullanım verisi

Claude Code verisi durum satırından, Codex verisi yerel oturum kayıtlarından, Antigravity verisi `agy usage --json` çıktısından okunur. Oranlar ve geçmiş bilgisayarınızda kalır; Agent Paddock'un kendi kodunda ağ isteği yoktur. `agy`, Git, Herdr ve ajanlarınız kendi ağ davranışı olan ayrı programlardır.

## Dil

Arayüz varsayılan olarak İngilizcedir; Türkçe için Paddock settings → General → Language / Dil. Ajanlara giden metinlerin dili ayrıdır ve her projenin kendi ayarından seçilir (varsayılan İngilizce).

## Geliştirme

`npm test` Node.js 22.15 veya üstünü ister; uygulama için 20 yeterlidir. Ayrıntılar: [CONTRIBUTING.md](CONTRIBUTING.md) ve [docs/architecture.md](docs/architecture.md).

## Lisans

[MIT](LICENSE). Ticari amaçlar dahil kullanabilir, değiştirebilir, fork edebilir, paylaşabilir ve satabilirsiniz. Yazılımın kopyalarında veya önemli bölümlerinde telif ve lisans bildirimini koruyun.

Üçüncü taraf malzemeler kendi lisanslarını korur; ayrıntılar [THIRD_PARTY.md](THIRD_PARTY.md) dosyasında.
