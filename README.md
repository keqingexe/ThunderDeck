# My Control Center (Thunderobot RS / Uniwill on Linux)

[🇹🇷 Türkçe README](README.tr.md)

I run CachyOS (Arch-based) with Hyprland (Wayland) on a **Thunderobot RS** (Intel i7-14700HX + RTX 5060). On Linux, neither Tuxedo Control Center nor OpenRGB worked on my laptop — the keyboard backlight, sensors, and hardware controls only worked in the Windows control center.

After poking around the system, I figured out why:
- The chassis is Uniwill / TongFang based (`UNIW0001:00` touchpad, `ABBC0F72-8EA1-11D1-00A0-C90629100000` WMI GUID).
- There is no separate USB HID RGB controller; keyboard/logo RGB and EC features go straight through WMI/ACPI (`INOU0000:00`).
- Newer Linux kernels already ship the `uniwill-laptop` driver in-tree, it just doesn't auto-load because `THUNDEROBOT RS` isn't in its DMI list yet.

Loading it with `sudo modprobe uniwill-laptop force=1` immediately exposed `/sys/class/leds/uniwill:multicolor:kbd_backlight`, `hwmon` fan/temp sensors, battery charge protection modes, and EC controls. I also extracted the OEM Windows `GCUService.exe` and mapped out its EC registers (documented in [docs/EC_REGISTERS.md](docs/EC_REGISTERS.md)), which let me unlock **real hardware Fan Boost (`0x0751 = 0x40`)** on Linux via `acpi_call`.

Instead of echoing numbers into sysfs every day, I built this control center in **Rust + Tauri v2 + React**.

> **Compatibility note:** Every single test and daily run has been done on **Arch / CachyOS + Hyprland (Wayland)** with a Thunderobot RS (`BIOS N.1.17THU10`, `EC 1.17`). I do **not** guarantee full compatibility on **X11**, **KDE Plasma**, GNOME, or other distros/laptop revisions — especially features like the Wayland Layer-Shell HUD overlay, `grim` screen ambilight, and raw EC registers.

## Features

- **Live Telemetry & Extended NVIDIA GPU Stats:** CPU (temp, usage, MHz) and GPU (temp, usage, Watt, core/VRAM clocks, P-State, VRAM usage, `prime-run` status), RAM, live network speed (↓/↑ KB/s), dual fan RPM + PWM, and live battery draw (Watt) with estimated remaining time.
- **Hardware Fan Boost (~5000 RPM):** One-click real Uniwill EC Fan Boost (`0x0751 = 0x40`) via `acpi_call` / `\_SB.AMW0.WMBC`. Verified on Thunderobot RS (`2750 RPM → 4979 RPM`).
- **Custom Power Profiles:** Create, edit, and switch between detailed profiles controlling **Intel RAPL PL1 / PL2 TDP (W)**, **CPU Governor**, **EPP**, **Intel Turbo Boost**, **Max CPU Perf %**, **NVIDIA GPU cTGP offset**, plus optional linked battery charge mode and RGB effect.
- **Keyboard RGB & Effects Engine:** Static, Breathing, Rainbow, Cyber Pulse, Temperature Reactive, **Screen Ambilight** (Wayland screen average color via `grim`), and **PipeWire Music Bass Pro** (sub-bass + kick punch + customizable beat-drop flash + optional Club mode).
- **Smart Automation & Auto Game Mode:**
  - Automatically detects **Steam / Proton, Lutris, Wine, Heroic, and Gamescope** games (no manual list needed) — switches power profile, RGB, and opens the top-left HUD overlay, then restores everything when the game exits.
  - **Notification Flash:** Double-blinks the keyboard on incoming D-Bus desktop notifications.
  - **Low-Battery Warning Pulse:** Pulses red when discharging below your chosen threshold.
  - **Idle RGB Off:** Turns off keyboard lighting after a configurable idle timeout (no root required).
- **Fullscreen Gaming HUD Overlay:** Transparent, click-through **Wayland Layer-Shell `OVERLAY`** that stays pinned over `SUPER+F` fullscreen games. Customizable corner, scale, opacity, visible rows (`FPS`, `CPU`, `GPU`, `RAM`, `VRAM`, `Fan & W`), and live FPS/frametime reading from MangoHud CSV logs.
- **Process & Resource Monitor:** See per-app **RAM (MB), CPU %, GPU %, VRAM (MB), and Disk I/O**, search/sort, and send `SIGTERM` cleanly.
- **1-Hour Session History:** Tracks CPU/GPU temperatures, GPU Watt, and max fan RPM every 5 seconds with summary stats and SVG charts.
- **Thermal Alerts:** Sends desktop notifications (`notify-send`) when CPU/GPU crosses your threshold (default 90°C / 88°C).
- **System Tray, Single Instance & Boot/SDDM Daemon:** Closing the window hides it to the tray so effects keep running, launching again focuses the existing window instead of opening a duplicate, and `install-udev.sh` sets up `thunderobot-rgb.service` so your RGB starts right at the SDDM login screen.

## Setup (Arch / CachyOS + Hyprland)

### 1. Load `uniwill-laptop` automatically at boot

```bash
echo "uniwill-laptop" | sudo tee /etc/modules-load.d/uniwill.conf
echo "options uniwill-laptop force=1" | sudo tee /etc/modprobe.d/uniwill.conf
sudo modprobe uniwill-laptop force=1
```

### 2. Install runtime tools (optional per feature)

```bash
# Fullscreen-proof HUD overlay
sudo pacman -S --needed gtk-layer-shell

# Hardware Fan Boost (use acpi_call-dkms on linux-cachyos)
sudo pacman -S --needed acpi_call-dkms linux-cachyos-headers
sudo modprobe acpi_call

# Live FPS in HUD (optional)
sudo pacman -S --needed mangohud
```

For live FPS inside games via MangoHud, add this to Steam launch options:
```
MANGOHUD_CONFIG=output_folder=/tmp,autostart_log=1 mangohud %command%
```

### 3. Install passwordless udev/systemd rules & boot RGB daemon

```bash
chmod +x install-udev.sh
sudo ./install-udev.sh
```

> Note: `install-udev.sh` creates a `thunderobot` group with `0660` permissions (instead of world-writable `0666`) and adds your user to it. Log out and back in once after running it for group membership to take effect.

### 4. Build & Run

Dependencies: `rust`, `nodejs`, `npm`, `webkit2gtk-4.1`, `gtk3`, `libayatana-appindicator`.

```bash
npm install
npm run build
cargo build --release --manifest-path src-tauri/Cargo.toml
./src-tauri/target/release/thunderobot-cc
```

### Hyprland Autostart (silent tray launch)

```conf
exec-once = /path/to/ThunderDeck/src-tauri/target/release/thunderobot-cc --minimized
```

## Notes & Known Limitations

- The mainline `uniwill-laptop` driver limits keyboard RGB channels to `0–50` (51 discrete steps per channel), and both the keyboard and chassis logo LED share EC registers `0x0769–0x076B`. Because the OEM `GCUService.exe` effect method bodies are obfuscated, smooth transitions are currently software-paced at ~30 FPS (setting speed to `3–5` looks smoothest).
- All testing was done strictly on **Arch/CachyOS + Hyprland (Wayland)**. Things may behave differently or not work on X11, KDE, or other Uniwill BIOS versions.
