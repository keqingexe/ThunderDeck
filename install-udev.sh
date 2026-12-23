#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BINARY="$SCRIPT_DIR/src-tauri/target/release/thunderobot-cc"
TARGET_USER="${SUDO_USER:-$USER}"
TARGET_HOME="$(getent passwd "$TARGET_USER" | cut -d: -f6)"
CONFIG_FILE="$TARGET_HOME/.config/thunderobot-cc/config.json"

GROUP_NAME="thunderobot"
RULE_FILE="/etc/udev/rules.d/99-thunderobot-cc.rules"
SERVICE_FILE="/etc/systemd/system/thunderobot-rgb.service"
POWER_PERMS_SERVICE="/etc/systemd/system/thunderobot-power-perms.service"

# 0. Create dedicated hardware-access group and add target user (avoid world-writable 0666)
USER_ADDED_TO_GROUP=0
if ! getent group "$GROUP_NAME" >/dev/null 2>&1; then
  groupadd --system "$GROUP_NAME"
fi
if [ -n "$TARGET_USER" ] && [ "$TARGET_USER" != "root" ]; then
  if ! id -nG "$TARGET_USER" | tr ' ' '\n' | grep -qx "$GROUP_NAME"; then
    usermod -aG "$GROUP_NAME" "$TARGET_USER"
    USER_ADDED_TO_GROUP=1
  fi
fi

# 1. Persistent rootless udev rules (group-scoped 0660, including 'bind' for platform driver attributes)
cat <<'EOF' | tee "$RULE_FILE" > /dev/null
# Thunderobot / Uniwill Linux Control Center - group-scoped sysfs permissions (thunderobot:0660)
ACTION=="add|change|bind", SUBSYSTEM=="leds", KERNEL=="uniwill:multicolor:*", RUN+="/bin/sh -c 'chgrp thunderobot /sys/class/leds/%k/brightness /sys/class/leds/%k/multi_intensity && chmod 0660 /sys/class/leds/%k/brightness /sys/class/leds/%k/multi_intensity'"
ACTION=="add|change|bind", SUBSYSTEM=="platform", KERNEL=="INOU0000:00", RUN+="/bin/sh -c 'chgrp thunderobot /sys/devices/platform/INOU0000:00/fn_lock /sys/devices/platform/INOU0000:00/super_key_enable /sys/devices/platform/INOU0000:00/touchpad_toggle_enable /sys/devices/platform/INOU0000:00/rainbow_animation /sys/devices/platform/INOU0000:00/breathing_in_suspend /sys/devices/platform/INOU0000:00/ac_auto_boot /sys/devices/platform/INOU0000:00/usb_powershare_high /sys/devices/platform/INOU0000:00/usb_c_power_priority /sys/devices/platform/INOU0000:00/ctgp_offset 2>/dev/null; chmod 0660 /sys/devices/platform/INOU0000:00/fn_lock /sys/devices/platform/INOU0000:00/super_key_enable /sys/devices/platform/INOU0000:00/touchpad_toggle_enable /sys/devices/platform/INOU0000:00/rainbow_animation /sys/devices/platform/INOU0000:00/breathing_in_suspend /sys/devices/platform/INOU0000:00/ac_auto_boot /sys/devices/platform/INOU0000:00/usb_powershare_high /sys/devices/platform/INOU0000:00/usb_c_power_priority /sys/devices/platform/INOU0000:00/ctgp_offset 2>/dev/null || true'"
ACTION=="add|change|bind", SUBSYSTEM=="power_supply", KERNEL=="BAT0", RUN+="/bin/sh -c 'chgrp thunderobot /sys/class/power_supply/BAT0/charge_types && chmod 0660 /sys/class/power_supply/BAT0/charge_types'"
EOF

apply_group_perms() {
  chgrp "$GROUP_NAME" "$@" 2>/dev/null || true
  chmod 0660 "$@" 2>/dev/null || true
}

# Apply permissions immediately without needing a reboot
apply_group_perms /sys/class/leds/uniwill:multicolor:*/brightness /sys/class/leds/uniwill:multicolor:*/multi_intensity
apply_group_perms /sys/devices/platform/INOU0000:00/{fn_lock,super_key_enable,touchpad_toggle_enable,rainbow_animation,breathing_in_suspend,ac_auto_boot,usb_powershare_high,usb_c_power_priority,ctgp_offset}
apply_group_perms /sys/class/power_supply/BAT0/charge_types
apply_group_perms /sys/class/powercap/intel-rapl:0/constraint_*_power_limit_uw
apply_group_perms /sys/devices/system/cpu/cpu*/cpufreq/scaling_governor /sys/devices/system/cpu/cpu*/cpufreq/energy_performance_preference
apply_group_perms /sys/devices/system/cpu/intel_pstate/no_turbo /sys/devices/system/cpu/intel_pstate/max_perf_pct

udevadm control --reload-rules
echo "✓ udev kuralları ($GROUP_NAME:0660) ve RAPL/CPU güç izinleri uygulandı!"

# 1b. Persistent boot-time RAPL / cpufreq / intel_pstate / acpi_call permissions (group-scoped 0660)
echo "acpi_call" | tee /etc/modules-load.d/acpi_call.conf > /dev/null
modprobe acpi_call 2>/dev/null || true
apply_group_perms /proc/acpi/call

cat <<'EOF' | tee "$POWER_PERMS_SERVICE" > /dev/null
[Unit]
Description=Thunderobot Control Center Power & EC Sysfs Permissions
After=systemd-udevd.service systemd-modules-load.service

[Service]
Type=oneshot
ExecStart=/bin/bash -c 'chgrp thunderobot /sys/class/powercap/intel-rapl:0/constraint_*_power_limit_uw /sys/devices/system/cpu/cpu*/cpufreq/scaling_governor /sys/devices/system/cpu/cpu*/cpufreq/energy_performance_preference /sys/devices/system/cpu/intel_pstate/no_turbo /sys/devices/system/cpu/intel_pstate/max_perf_pct /proc/acpi/call 2>/dev/null || true; chmod 0660 /sys/class/powercap/intel-rapl:0/constraint_*_power_limit_uw /sys/devices/system/cpu/cpu*/cpufreq/scaling_governor /sys/devices/system/cpu/cpu*/cpufreq/energy_performance_preference /sys/devices/system/cpu/intel_pstate/no_turbo /sys/devices/system/cpu/intel_pstate/max_perf_pct /proc/acpi/call 2>/dev/null || true'
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now thunderobot-power-perms.service
echo "✓ thunderobot-power-perms.service aktif (Güç Profilleri & Donanım Fan Boost '$GROUP_NAME' grubuyla 0660 çalışacak)!"
if [ "$USER_ADDED_TO_GROUP" -eq 1 ]; then
  echo "ℹ '$TARGET_USER' kullanıcısı '$GROUP_NAME' grubuna eklendi. Yeni izinlerin aktif olması için oturumu kapatıp aç (veya sistemi yeniden başlat)."
fi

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
