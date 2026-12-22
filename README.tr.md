# Kontrol Panelim (Thunderobot RS / Uniwill Linux)

[🇬🇧 English README](README.md)

CachyOS (Arch tabanlı) + Hyprland (Wayland) kullanıyorum. Laptopum **Thunderobot RS** (Intel i7-14700HX + RTX 5060). Linux'ta ne Tuxedo Control Center ne de OpenRGB klavye ışığını veya sensörleri görüyordu; her şey sadece Windows tarafında çalışıyordu.

Biraz kurcalayınca olayın şu olduğu ortaya çıktı:
- Laptopun kasası Uniwill / TongFang tabanlı (`UNIW0001:00` touchpad, `ABBC0F72-8EA1-11D1-00A0-C90629100000` WMI GUID).
- Ayrı bir USB HID RGB çipi yok; klavye/logo ışığı ve EC ayarları doğrudan WMI/ACPI (`INOU0000:00`) üzerinden gidiyor.
- Güncel Linux kernelinde `uniwill-laptop` sürücüsü zaten dahili geliyor, sadece DMI listesinde `THUNDEROBOT RS` olmadığı için otomatik yüklenmiyor.

`sudo modprobe uniwill-laptop force=1` yapınca `/sys/class/leds/uniwill:multicolor:kbd_backlight`, `hwmon` fan/sıcaklık sensörleri, pil koruma modları ve EC ayarları direkt açıldı. Ayrıca Windows'taki `GCUService.exe` dosyasını çıkarıp EC register haritasını çıkardım ([docs/EC_REGISTERS.md](docs/EC_REGISTERS.md)) ve bu sayede `acpi_call` üzerinden **gerçek donanım Fan Boost (`0x0751 = 0x40`)** özelliğini de Linux'ta çalıştırdım.

Her seferinde terminalden sysfs'e `echo` atmak yerine **Rust + Tauri v2 + React** ile kendi Control Center'ımı yazdım.

> **Uyumluluk notu:** Tüm testler ve günlük kullanım **Arch / CachyOS + Hyprland (Wayland)** üzerinde Thunderobot RS (`BIOS N.1.17THU10`, `EC 1.17`) ile yapıldı. **X11**, **KDE Plasma**, GNOME veya farklı dağıtımlarda/BIOS sürümlerinde çalışacağı konusunda bir garanti vermiyorum (özellikle Wayland Layer-Shell HUD overlay, `grim` ekran ambilight ve ham EC registerları).

## Neler Yapabiliyor?

- **Canlı Telemetri & Detaylı NVIDIA GPU İzleme:** CPU (sıcaklık, kullanım, MHz), GPU (sıcaklık, kullanım, Watt, GPU/VRAM MHz, P-State, VRAM kullanımı, `prime-run` durumu), RAM, canlı ağ hızı (↓/↑ KB/s), çift fan RPM + PWM ve canlı pil gücü (Watt) ile tahmini kalan süre.
- **Donanım Fan Boost (~5000 RPM):** `acpi_call` / `\_SB.AMW0.WMBC` üzerinden gerçek Uniwill EC Fan Boost (`0x0751 = 0x40`). Thunderobot RS üzerinde doğrulandı (`2750 RPM → 4979 RPM`).
- **Özel Güç Profilleri:** **Intel RAPL PL1 / PL2 TDP (W)**, **CPU Governor**, **EPP**, **Intel Turbo Boost**, **Max CPU Perf %**, **NVIDIA GPU cTGP offset** ve isteğe bağlı bağlı pil modu + RGB efekti ile kendi profillerini oluşturup tek tıkla uygulama.
- **Klavye RGB & Efekt Motoru:** Sabit Renk, Nefes Alma, Gökkuşağı, Cyber Pulse, Termal Tepki, **Ekran Ambilight** (`grim` ile ekrandaki ortalama renge uyum) ve **PipeWire Müzik Bas Pro** (sub-bass + kick punch + özelleştirilebilir beat-drop flaşı + opsiyonel Club modu).
- **Akıllı Otomasyon & Otomatik Oyun Modu:**
  - **Steam / Proton, Lutris, Wine, Heroic ve Gamescope** oyunlarını manuel liste gerektirmeden otomatik algılar; oyun güç profiline, RGB rengine ve sol üst HUD'a geçip oyun kapanınca her şeyi geri döndürür.
  - **Bildirim Flaşı:** D-Bus bildirimlerinde klavyeyi seçtiğin renkte 2 kez yakıp söndürür.
  - **Düşük Pil Kırmızı Nabız:** Pil belirlediğin eşiğin altına düşüp boşalırken kırmızı uyarı verir.
  - **Boşta Kalınca Kapat:** Ayarladığın süre boyunca hareket olmazsa klavye ışığını kapatır (root gerektirmez).
- **Tam Ekran Oyun İçi HUD Overlay:** `SUPER+F` tam ekran oyunların üstünde bile sabit kalan, tıklamayı geçiren şeffaf **Wayland Layer-Shell `OVERLAY`**. Köşe, ölçek, opaklık, satır seçimi (`FPS`, `CPU`, `GPU`, `RAM`, `VRAM`, `Fan & W`) ve MangoHud CSV loglarından canlı FPS/frametime.
- **Uygulama & Süreç Kaynak Monitörü:** Hangi uygulamanın kaç MB **RAM**, **% CPU**, **% GPU**, **MB VRAM** ve **Disk I/O** tükettiğini arama/sıralama ve `SIGTERM` ile kapatma.
- **1 Saatlik Isı & Performans Geçmişi:** Her 5 saniyede kaydedilen CPU/GPU sıcaklığı, GPU Watt ve max fan RPM grafikleri + özet istatistikler.
- **Termal Uyarılar:** CPU/GPU belirlediğin eşiği (varsayılan 90°C / 88°C) geçerse `notify-send` ile masaüstü bildirimi.
- **System Tray, Tek Örnek (Single Instance) & Boot/SDDM Daemon:** Pencereyi kapatınca tray'e gizlenir, tekrar açınca ikinci süreç yerine mevcut pencere öne gelir ve `install-udev.sh` ile kurulan `thunderobot-rgb.service` sayesinde RGB efekti daha SDDM ekranında başlar.

## Kurulum (Arch / CachyOS + Hyprland)

### 1. `uniwill-laptop` sürücüsünü boot'ta otomatik yükle

```bash
echo "uniwill-laptop" | sudo tee /etc/modules-load.d/uniwill.conf
echo "options uniwill-laptop force=1" | sudo tee /etc/modprobe.d/uniwill.conf
sudo modprobe uniwill-laptop force=1
```

### 2. Ek araçlar (özelliklere göre opsiyonel)

```bash
# Tam ekran oyun üstü HUD overlay için
sudo pacman -S --needed gtk-layer-shell

# Donanım Fan Boost için (linux-cachyos kullanıyorsan acpi_call-dkms)
sudo pacman -S --needed acpi_call-dkms linux-cachyos-headers
sudo modprobe acpi_call

# HUD'da canlı FPS görmek için
sudo pacman -S --needed mangohud
```

Steam başlatma seçeneklerine eklersen MangoHud üzerinden canlı FPS bizim HUD'da görünür:
```
MANGOHUD_CONFIG=output_folder=/tmp,autostart_log=1 mangohud %command%
```

### 3. Şifresiz izinler & SDDM RGB servisini kur

```bash
chmod +x install-udev.sh
sudo ./install-udev.sh
```

> Not: `install-udev.sh` herkese yazılabilir `0666` yerine `thunderobot` grubu ve `0660` izni oluşturup kullanıcını bu gruba ekler. Grup izninin aktif olması için kurulumdan sonra bir kez oturumu kapatıp açman gerekir.

### 4. Derle ve Çalıştır

Gereksinimler: `rust`, `nodejs`, `npm`, `webkit2gtk-4.1`, `gtk3`, `libayatana-appindicator`.

```bash
npm install
npm run build
cargo build --release --manifest-path src-tauri/Cargo.toml
./src-tauri/target/release/thunderobot-cc
```

### Hyprland Otomatik Başlatma (tray'de sessiz başlangıç)

```conf
exec-once = /path/to/ThunderDeck/src-tauri/target/release/thunderobot-cc --minimized
```

## Notlar ve Bilinen Kısıtlar

- Mainline `uniwill-laptop` sürücüsü klavye RGB kanallarını `0–50` (51 kademe) ile sınırlıyor ve klavye ile kasa logo LED'i aynı EC registerlarını (`0x0769–0x076B`) paylaşıyor. Orijinal `GCUService.exe` içindeki efekt metot gövdeleri obfuscate/şifreli olduğu için geçişler şimdilik yazılım tarafında ~30 FPS olarak sürülüyor (hızı `3–5` civarında tutmak en akıcı sonucu veriyor).
- Tüm testler **Arch/CachyOS + Hyprland (Wayland)** üzerinde yapıldı. X11, KDE veya diğer Uniwill BIOS revizyonlarında bazı özellikler farklı davranabilir ya da çalışmayabilir.
