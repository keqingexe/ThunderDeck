#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BINARY="$SCRIPT_DIR/src-tauri/target/release/thunderobot-cc"
TARGET_USER="${SUDO_USER:-$USER}"
TARGET_HOME="$(getent passwd "$TARGET_USER" | cut -d: -f6)"
CONFIG_FILE="$TARGET_HOME/.config/thunderobot-cc/config.json"

RULE_FILE="/etc/udev/rules.d/99-thunderobot-cc.rules"
SERVICE_FILE="/etc/systemd/system/thunderobot-rgb.service"

# 1. Persistent rootless udev rules (including 'bind' for platform driver attributes)
cat <<'EOF' | tee "$RULE_FILE" > /dev/null
# Thunderobot / Uniwill Linux Control Center - rootless sysfs permissions
ACTION=="add|change|bind", SUBSYSTEM=="leds", KERNEL=="uniwill:multicolor:*", RUN+="/bin/chmod 0666 /sys/class/leds/%k/brightness /sys/class/leds/%k/multi_intensity"
ACTION=="add|change|bind", SUBSYSTEM=="platform", KERNEL=="INOU0000:00", RUN+="/bin/chmod 0666 /sys/devices/platform/INOU0000:00/fn_lock /sys/devices/platform/INOU0000:00/super_key_enable /sys/devices/platform/INOU0000:00/touchpad_toggle_enable /sys/devices/platform/INOU0000:00/rainbow_animation /sys/devices/platform/INOU0000:00/breathing_in_suspend /sys/devices/platform/INOU0000:00/ac_auto_boot /sys/devices/platform/INOU0000:00/usb_powershare_high /sys/devices/platform/INOU0000:00/usb_c_power_priority /sys/devices/platform/INOU0000:00/ctgp_offset"
ACTION=="add|change|bind", SUBSYSTEM=="power_supply", KERNEL=="BAT0", RUN+="/bin/chmod 0666 /sys/class/power_supply/BAT0/charge_types"
EOF

# Apply permissions immediately without needing a reboot
chmod 0666 /sys/class/leds/uniwill:multicolor:*/brightness /sys/class/leds/uniwill:multicolor:*/multi_intensity 2>/dev/null || true
chmod 0666 /sys/devices/platform/INOU0000:00/{fn_lock,super_key_enable,touchpad_toggle_enable,rainbow_animation,breathing_in_suspend,ac_auto_boot,usb_powershare_high,usb_c_power_priority,ctgp_offset} 2>/dev/null || true
chmod 0666 /sys/class/power_supply/BAT0/charge_types 2>/dev/null || true

udevadm control --reload-rules
echo "✓ udev kuralları (add|change|bind) yüklendi ve izinler anında uygulandı!"

# 2. Boot/SDDM headless RGB daemon systemd service
if [ -x "$BINARY" ]; then
  cat <<EOF | tee "$SERVICE_FILE" > /dev/null
[Unit]
Description=Thunderobot Control Center Boot/SDDM RGB Daemon
After=systemd-modules-load.service systemd-udevd.service
Before=display-manager.service

[Service]
Type=simple
ExecStart="$BINARY" --daemon "$CONFIG_FILE"
Restart=on-failure
RestartSec=2

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable --now thunderobot-rgb.service
  echo "✓ thunderobot-rgb.service aktif! Artık daha SDDM ekranında RGB efektin otomatik başlayacak."
fi
