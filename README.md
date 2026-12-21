# Kontrol Panelim (Thunderobot RS / Uniwill Linux)

CachyOS + Hyprland kullanıyorum. Laptopum Thunderobot RS (i7-14700HX + RTX 5060) ve Linux'ta ne Tuxedo Control Center ne de OpenRGB klavye ışığını veya sensörleri görmüyordu, sadece Windows dualboot tarafında kendi Control Center'ı çalışıyordu.

Biraz kurcalayınca olayın şu olduğu ortaya çıktı:
- Laptopun kasası Uniwill / TongFang tabanlı (`UNIW0001:00` touchpad, `ABBC0F72-8EA1-11D1-00A0-C90629100000` WMI GUID).
- Ayrı bir USB HID RGB çipi yok, klavye ışığı ve diğer ayarlar doğrudan WMI/EC üzerinden gidiyor.
- Güncel Linux kernelinde zaten `uniwill-laptop` sürücüsü dahili geliyor, sadece DMI listesinde `THUNDEROBOT RS` olmadığı için otomatik yüklenmiyor.

`sudo modprobe uniwill-laptop force=1` yapınca `/sys/class/leds/uniwill:multicolor:kbd_backlight`, fan/sıcaklık `hwmon` sensörleri, pil koruma modları ve diğer EC ayarları direkt açıldı. Her seferinde terminalden sysfs'e `echo` atmak yerine Rust + Tauri ile kendi Control Center'ımı yazdım.

## Neler Yapabiliyor?

- **Canlı Telemetri:** CPU (i7-14700HX) ve GPU (RTX 5060) sıcaklık, kullanım, frekans/watt bilgisi ve çift fan RPM + PWM takibi.
- **Klavye RGB & Efekt Motoru:** Rust tarafında arka planda çalışan efekt motoru ile Sabit Renk, Nefes Alma, Gökkuşağı, Cyber Pulse (çift renk), Termal Tepki (CPU ısısına göre renk değişimi) ve **PipeWire Müzik Reaktif** (çalan müziğin bas ritmine göre klavye ışığı). HEX kod girişi, hazır renkler ve parlaklık (0–4) ayarı var.
- **Özel Güç Profilleri:** Intel RAPL (PL1 / PL2 TDP watt), CPU Governor, EPP, Intel Turbo Boost, Max Perf % ve NVIDIA GPU cTGP offset ayarlarıyla kendi güç profillerini oluşturup kaydedebiliyor ve tek tıkla uygulayabiliyorsun (istersen profile özel pil modu ve RGB efekti de bağlayabiliyorsun).
- **Termal Uyarılar:** CPU veya GPU belirlediğin sıcaklık eşiğini (varsayılan 90°C / 88°C) geçerse `notify-send` ile masaüstü uyarısı gönderiyor.
- **System Tray & Boot/SDDM Daemon:** Pencereyi kapattığında uygulama tray'e gizleniyor ve tek örnek (single-instance) kilidiyle ikinci kez açıldığında mevcut pencereyi öne getiriyor. `install-udev.sh` ayrıca `thunderobot-rgb.service` kurarak daha SDDM giriş ekranında bile RGB efektini başlatıyor.
- **Güç & Pil:** Pil şarj koruma modu (`Standard`, `Long_Life`, `Trickle`), NVIDIA GPU cTGP offset, AC Auto Boot, USB PowerShare.
- **Sistem Ayarları:** Fn kilidi (`fn_lock`), Super/Windows tuşu kilidi, touchpad kısayolu, uykuda nefes alma LED'i.

## Kurulum (Arch / CachyOS)

### 1. `uniwill-laptop` sürücüsünü boot'ta otomatik yükle

```bash
echo "uniwill-laptop" | sudo tee /etc/modules-load.d/uniwill.conf
echo "options uniwill-laptop force=1" | sudo tee /etc/modprobe.d/uniwill.conf
sudo modprobe uniwill-laptop force=1
```

### 2. Şifresiz kontrol için udev izinlerini kur

```bash
chmod +x install-udev.sh
sudo ./install-udev.sh
```

### 3. Derle ve Çalıştır

Gereksinimler: `rust`, `nodejs`, `npm`, `webkit2gtk-4.1`, `gtk3`, `libayatana-appindicator`.

```bash
npm install
npm run build
cargo build --release --manifest-path src-tauri/Cargo.toml
```

Derlenen binary:

```bash
./src-tauri/target/release/thunderobot-cc
```

### Hyprland Otomatik Başlatma (Tray'de Sessiz Başlangıç)

`hyprland.conf` içine şunu eklersen bilgisayar açılır açılmaz tray'de başlar ve son bıraktığın RGB efekti otomatik devreye girer:

```conf
exec-once = /path/to/My-Control-Center/src-tauri/target/release/thunderobot-cc --minimized
```

## Not

`uniwill-laptop force=1` tüm Uniwill EC bayraklarını açtığı için bazı ayarlar (örneğin AC Auto Boot, USB PowerShare veya donanım lightbar'ı) her BIOS/anakart revizyonunda fiziksel olarak desteklenmeyebilir. Klavye RGB, fan RPM/sıcaklık sensörleri, pil şarj modları ve temel kısayollar Thunderobot RS (BIOS `N.1.17THU10`) üzerinde test edilip doğrulandı.
