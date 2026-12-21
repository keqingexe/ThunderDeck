export interface Telemetry {
  cpu_model: string;
  cpu_temp: number;
  cpu_usage: number;
  cpu_freq_mhz: number;
  ram_used_mb: number;
  ram_total_mb: number;
  gpu_name: string;
  gpu_temp: number;
  gpu_usage: number;
  gpu_power_w: number;
  gpu_vram_used_mb: number;
  gpu_vram_total_mb: number;
  gpu_clock_mhz: number;
  gpu_mem_clock_mhz: number;
  gpu_pstate: string;
  gpu_power_min_w: number;
  gpu_power_max_w: number;
  prime_run_available: boolean;
  fan1_rpm: number;
  fan1_pwm_pct: number;
  fan2_rpm: number;
  fan2_pwm_pct: number;
  battery_percent: number;
  battery_status: string;
  battery_health_pct: number;
  battery_power_w: number;
  battery_time_remaining_min: number | null;
  charge_type: string;
  charge_types_available: string[];
  net_rx_kbps: number;
  net_tx_kbps: number;
  driver_loaded: boolean;
  has_write_permission: boolean;
}

export interface ControlsState {
  fn_lock: boolean;
  super_key_enable: boolean;
  touchpad_toggle_enable: boolean;
  rainbow_animation: boolean;
  breathing_in_suspend: boolean;
  ac_auto_boot: boolean;
  usb_powershare_high: boolean;
  usb_c_power_priority: string;
  ctgp_offset: number;
}

export type RgbEffect =
  | "static"
  | "breathing"
  | "rainbow"
  | "cyber_pulse"
  | "temp_reactive"
  | "ambilight"
  | "audio_reactive";

export type HudPosition =
  | "top_left"
  | "top_right"
  | "bottom_left"
  | "bottom_right";

export interface HudConfig {
  position: HudPosition;
  scale: number;
  opacity: number;
  margin_x: number;
  margin_y: number;
  show_fps: boolean;
  show_cpu: boolean;
  show_gpu: boolean;
  show_ram: boolean;
  show_vram: boolean;
  show_footer: boolean;
}

export interface FpsInfo {
  fps: number | null;
  frametime_ms: number | null;
  source: string;
  mangohud_installed: boolean;
}

export interface FanBoostStatus {
  available: boolean;
  writable: boolean;
  enabled: boolean;
  mode_byte: number;
}

export interface AudioBands {
  bass: number;
  punch: number;
  drop_flash: number;
  beat_hue: number;
}

export interface AutomationConfig {
  notif_flash_enabled: boolean;
  notif_flash_r: number;
  notif_flash_g: number;
  notif_flash_b: number;
  low_battery_rgb_enabled: boolean;
  low_battery_threshold: number;
  idle_off_enabled: boolean;
  idle_timeout_secs: number;
  game_mode_enabled: boolean;
  auto_hud_on_game: boolean;
  game_processes: string[];
  game_profile_id: string;
  normal_profile_id: string;
  game_rgb_r: number;
  game_rgb_g: number;
  game_rgb_b: number;
  game_rgb_effect: string;
  drop_flash_r: number;
  drop_flash_g: number;
  drop_flash_b: number;
  music_bass_club_mode: boolean;
}

export interface AutomationRuntimeStatus {
  is_idle: boolean;
  idle_secs: number;
  low_battery_active: boolean;
  active_game: string | null;
  ambilight_rgb: [number, number, number];
}

export interface HistoryPoint {
  ts_secs: number;
  cpu_temp: number;
  gpu_temp: number;
  cpu_usage: number;
  gpu_usage: number;
  gpu_power_w: number;
  fan1_rpm: number;
  fan2_rpm: number;
  ram_used_mb: number;
}

export interface SessionHistoryReport {
  points: HistoryPoint[];
  max_cpu_temp: number;
  max_gpu_temp: number;
  avg_cpu_temp: number;
  avg_gpu_power_w: number;
  max_fan_rpm: number;
  duration_mins: number;
}

export interface ProcessInfo {
  pid: number;
  name: string;
  cpu_pct: number;
  ram_mb: number;
  gpu_pct: number;
  vram_mb: number;
  io_kbps: number;
}

export interface ProcessSnapshot {
  processes: ProcessInfo[];
  total_processes: number;
  net_rx_kbps: number;
  net_tx_kbps: number;
}

export interface ThermalAlertConfig {
  enabled: boolean;
  cpu_threshold: number;
  gpu_threshold: number;
  cooldown_secs: number;
}

export interface PowerProfile {
  id: string;
  name: string;
  description: string;
  builtin: boolean;
  pl1_watts: number;
  pl2_watts: number;
  governor: string;
  epp: string;
  turbo_boost: boolean;
  max_perf_pct: number;
  ctgp_offset: number;
  charge_type: string | null;
  rgb_effect: string | null;
}

export interface PowerProfilesStore {
  active_profile_id: string | null;
  profiles: PowerProfile[];
}

export interface PowerLiveStatus {
  pl1_watts: number;
  pl2_watts: number;
  governor: string;
  epp: string;
  turbo_boost: boolean;
  max_perf_pct: number;
  available_governors: string[];
  available_epps: string[];
  has_power_permission: boolean;
}

export interface LightingConfig {
  kbd_r: number;
  kbd_g: number;
  kbd_b: number;
  kbd_brightness: number;
  kbd_effect: RgbEffect;
  kbd_speed: number;
  kbd_secondary_r: number;
  kbd_secondary_g: number;
  kbd_secondary_b: number;
  status_r: number;
  status_g: number;
  status_b: number;
  status_brightness: number;
  status_available: boolean;
}

export const COLOR_PRESETS = [
  { name: "Cyber Cyan", hex: "#42f5e3", r: 66, g: 245, b: 227 },
  { name: "Neon Purple", hex: "#a855f7", r: 168, g: 85, b: 247 },
  { name: "Crimson Red", hex: "#ff2a5f", r: 255, g: 42, b: 95 },
  { name: "Hyper Pink", hex: "#ec4899", r: 236, g: 72, b: 153 },
  { name: "Matrix Green", hex: "#22c55e", r: 34, g: 197, b: 94 },
  { name: "Solar Gold", hex: "#f59e0b", r: 245, g: 158, b: 11 },
  { name: "Electric Blue", hex: "#3b82f6", r: 59, g: 130, b: 246 },
  { name: "Pure Ice", hex: "#e2f8ff", r: 226, g: 248, b: 255 },
];

export function rgbToHex(r: number, g: number, b: number): string {
  return (
    "#" +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
      .join("")
  );
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.replace("#", "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}
