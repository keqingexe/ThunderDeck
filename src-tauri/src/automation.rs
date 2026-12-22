use crate::hardware::{self, LightingConfig};
use crate::power::{self, PowerProfilesStore};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tokio::sync::RwLock;

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutomationConfig {
    pub notif_flash_enabled: bool,
    pub notif_flash_r: u8,
    pub notif_flash_g: u8,
    pub notif_flash_b: u8,

    pub low_battery_rgb_enabled: bool,
    pub low_battery_threshold: u32,

    pub idle_off_enabled: bool,
    pub idle_timeout_secs: u64,

    pub game_mode_enabled: bool,
    #[serde(default = "default_true")]
    pub auto_hud_on_game: bool,
    pub game_processes: Vec<String>,
    pub game_profile_id: String,
    pub normal_profile_id: String,
    pub game_rgb_r: u8,
    pub game_rgb_g: u8,
    pub game_rgb_b: u8,
    pub game_rgb_effect: String,

    pub drop_flash_r: u8,
    pub drop_flash_g: u8,
    pub drop_flash_b: u8,
    #[serde(default)]
    pub music_bass_club_mode: bool,
}

impl Default for AutomationConfig {
    fn default() -> Self {
        Self {
            notif_flash_enabled: true,
            notif_flash_r: 66,
            notif_flash_g: 245,
            notif_flash_b: 227,

            low_battery_rgb_enabled: true,
            low_battery_threshold: 20,

            idle_off_enabled: false,
            idle_timeout_secs: 300,

            game_mode_enabled: true,
            auto_hud_on_game: true,
            game_processes: vec!["blender".into()],
            game_profile_id: "turbo".into(),
            normal_profile_id: "balanced".into(),
            game_rgb_r: 255,
            game_rgb_g: 34,
            game_rgb_b: 64,
            game_rgb_effect: "static".into(),

            drop_flash_r: 255,
            drop_flash_g: 210,
            drop_flash_b: 60,
            music_bass_club_mode: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutomationRuntimeStatus {
    pub is_idle: bool,
    pub idle_secs: u64,
    pub low_battery_active: bool,
    pub active_game: Option<String>,
    pub ambilight_rgb: (u8, u8, u8),
}

pub struct AutomationRuntime {
    /// Remaining flash ticks (each ~55ms) for notification double-blink
    pub flash_ticks: AtomicU32,
    pub is_idle: AtomicBool,
    pub idle_secs: AtomicU32,
    pub low_battery_active: AtomicBool,
    pub ambilight_active: AtomicBool,
    pub ambilight_rgb: Mutex<(u8, u8, u8)>,
    pub active_game: RwLock<Option<String>>,
}

impl Default for AutomationRuntime {
    fn default() -> Self {
        Self {
            flash_ticks: AtomicU32::new(0),
            is_idle: AtomicBool::new(false),
            idle_secs: AtomicU32::new(0),
            low_battery_active: AtomicBool::new(false),
            ambilight_active: AtomicBool::new(false),
            ambilight_rgb: Mutex::new((66, 245, 227)),
            active_game: RwLock::new(None),
        }
    }
}

impl AutomationRuntime {
    pub fn trigger_notification_flash(&self) {
        // 16 ticks * ~55ms ~= 0.88s (2 crisp flashes)
        self.flash_ticks.store(16, Ordering::Relaxed);
    }

    pub async fn status(&self) -> AutomationRuntimeStatus {
        AutomationRuntimeStatus {
            is_idle: self.is_idle.load(Ordering::Relaxed),
            idle_secs: self.idle_secs.load(Ordering::Relaxed) as u64,
            low_battery_active: self.low_battery_active.load(Ordering::Relaxed),
            active_game: self.active_game.read().await.clone(),
            ambilight_rgb: *self
                .ambilight_rgb
                .lock()
                .unwrap_or_else(|e| e.into_inner()),
        }
    }
}

fn config_path() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("thunderobot-cc").join("automation.json")
}

pub fn load_config() -> AutomationConfig {
    let path = config_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(cfg) = serde_json::from_str::<AutomationConfig>(&raw) {
            return cfg;
        }
    }
    AutomationConfig::default()
}

pub fn save_config(cfg: &AutomationConfig) {
    let path = config_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(cfg) {
        let _ = fs::write(path, json);
    }
}

fn parse_ppm_average_rgb(data: &[u8]) -> Option<(u8, u8, u8)> {
    if data.len() < 12 || &data[0..2] != b"P6" {
        return None;
    }

    // Parse PPM header: P6 <width> <height> <maxval>\n<RGB bytes>
    let mut idx = 2;
    let mut tokens = 0;
    while idx < data.len() && tokens < 3 {
        // Skip whitespace & comments
        while idx < data.len() && (data[idx].is_ascii_whitespace() || data[idx] == b'#') {
            if data[idx] == b'#' {
                while idx < data.len() && data[idx] != b'\n' {
                    idx += 1;
                }
            } else {
                idx += 1;
            }
        }
        while idx < data.len() && !data[idx].is_ascii_whitespace() {
            idx += 1;
        }
        tokens += 1;
    }
    // Skip single whitespace byte after maxval
    if idx < data.len() && data[idx].is_ascii_whitespace() {
        idx += 1;
    }
    if idx >= data.len() {
        return None;
    }

    let pixels = &data[idx..];
    let mut r_sum: f64 = 0.0;
    let mut g_sum: f64 = 0.0;
    let mut b_sum: f64 = 0.0;
    let mut weight_sum: f64 = 0.0;

    for px in pixels.chunks_exact(3) {
        let r = px[0] as f64;
        let g = px[1] as f64;
        let b = px[2] as f64;
        let max_c = r.max(g).max(b);
        let min_c = r.min(g).min(b);
        // Ignore near-black letterbox pixels and weight saturated colors higher for vivid ambilight
        if max_c < 18.0 {
            continue;
        }
        let sat = if max_c > 0.0 {
            (max_c - min_c) / max_c
        } else {
            0.0
        };
        let w = 0.35 + sat * 2.2;
        r_sum += r * w;
        g_sum += g * w;
        b_sum += b * w;
        weight_sum += w;
    }

    if weight_sum <= 0.0 {
        return Some((18, 22, 32));
    }

    // Gentle saturation boost so keyboard looks vibrant
    let r = (r_sum / weight_sum) as f32;
    let g = (g_sum / weight_sum) as f32;
    let b = (b_sum / weight_sum) as f32;
    let avg = (r + g + b) / 3.0;
    let boost = 1.25;
    let rb = (avg + (r - avg) * boost).clamp(0.0, 255.0).round() as u8;
    let gb = (avg + (g - avg) * boost).clamp(0.0, 255.0).round() as u8;
    let bb = (avg + (b - avg) * boost).clamp(0.0, 255.0).round() as u8;
    Some((rb, gb, bb))
}

/// Captures a tiny 5% scaled Wayland screenshot via `grim` and computes a vibrant average RGB.
fn capture_screen_average_rgb() -> Option<(u8, u8, u8)> {
    let out = Command::new("grim")
        .args(["-t", "ppm", "-s", "0.05", "-"])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    parse_ppm_average_rgb(&out.stdout)
}

/// Spawns Screen-Sync / Ambilight sampler (0% CPU when not in `ambilight` mode).
pub fn spawn_ambilight_worker(runtime: Arc<AutomationRuntime>) {
    std::thread::spawn(move || {
        let mut smooth_r: f32 = 66.0;
        let mut smooth_g: f32 = 245.0;
        let mut smooth_b: f32 = 227.0;

        loop {
            if !runtime.ambilight_active.load(Ordering::Relaxed) {
                std::thread::sleep(Duration::from_millis(200));
                continue;
            }
            if let Some((r, g, b)) = capture_screen_average_rgb() {
                smooth_r = smooth_r * 0.55 + r as f32 * 0.45;
                smooth_g = smooth_g * 0.55 + g as f32 * 0.45;
                smooth_b = smooth_b * 0.55 + b as f32 * 0.45;
                let mut lock = runtime
                    .ambilight_rgb
                    .lock()
                    .unwrap_or_else(|e| e.into_inner());
                *lock = (
                    smooth_r.round() as u8,
                    smooth_g.round() as u8,
                    smooth_b.round() as u8,
                );
            }
            std::thread::sleep(Duration::from_millis(160));
        }
    });
}

/// Watches D-Bus desktop notifications and triggers keyboard double-flash when enabled.
pub fn spawn_notification_watcher(
    config: Arc<RwLock<AutomationConfig>>,
    runtime: Arc<AutomationRuntime>,
) {
    std::thread::spawn(move || {
        loop {
            let Ok(mut child) = Command::new("dbus-monitor")
                .args(["interface='org.freedesktop.Notifications',member='Notify'"])
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .spawn()
            else {
                std::thread::sleep(Duration::from_secs(5));
                continue;
            };

            if let Some(stdout) = child.stdout.take() {
                let reader = BufReader::new(stdout);
                for line in reader.lines().flatten() {
                    if line.contains("member=Notify") {
                        let enabled = config.blocking_read().notif_flash_enabled;
                        if enabled {
                            runtime.trigger_notification_flash();
                        }
                    }
                }
            }
            let _ = child.kill();
            let _ = child.wait();
            std::thread::sleep(Duration::from_secs(3));
        }
    });
}

fn read_input_activity_signature() -> (String, u64) {
    // 1. Hyprland cursor position
    let cursor = Command::new("hyprctl")
        .arg("cursorpos")
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default();

    // 2. Keyboard/touchpad interrupt count from /proc/interrupts (rootless!)
    let mut irq_sum = 0u64;
    if let Ok(raw) = fs::read_to_string("/proc/interrupts") {
        for line in raw.lines() {
            if line.contains("i8042")
                || line.contains("UNIW0001")
                || line.contains("hid")
                || line.contains("keyboard")
            {
                for tok in line.split_whitespace().skip(1) {
                    if let Ok(v) = tok.parse::<u64>() {
                        irq_sum = irq_sum.saturating_add(v);
                    } else {
                        break;
                    }
                }
            }
        }
    }
    (cursor, irq_sum)
}

fn is_ignored_wine_helper(name_lower: &str) -> bool {
    const IGNORED: &[&str] = &[
        "explorer.exe",
        "services.exe",
        "winedevice.exe",
        "plugplay.exe",
        "svchost.exe",
        "rpcss.exe",
        "tabtip.exe",
        "conhost.exe",
        "start.exe",
        "rundll32.exe",
        "msiexec.exe",
        "wineboot.exe",
        "wineserver",
        "steam.exe",
        "steamwebhelper",
        "steamservice",
        "epicwebhelper",
        "crashhandler",
        "crashing",
        "unitycrashhandler",
        "easteamproxy",
        "vortex",
        "ucrtbase",
    ];
    IGNORED.iter().any(|h| name_lower.contains(h))
}

fn extract_pretty_name(raw: &str) -> String {
    let cleaned = raw
        .replace('\\', "/")
        .split('/')
        .last()
        .unwrap_or(raw)
        .trim()
        .to_string();
    cleaned
        .strip_suffix(".exe")
        .or_else(|| cleaned.strip_suffix(".EXE"))
        .unwrap_or(&cleaned)
        .to_string()
}

/// Automatically detects any running Steam, Proton, Lutris, Wine, Heroic, or Gamescope game
/// without requiring manual configuration, plus optional extra user-added process names.
fn detect_running_game(extra_targets: &[String]) -> Option<String> {
    let lower_extra: Vec<(String, String)> = extra_targets
        .iter()
        .filter(|s| !s.trim().is_empty())
        .map(|s| (s.clone(), s.to_lowercase()))
        .collect();

    let Ok(entries) = fs::read_dir("/proc") else {
        return None;
    };

    let mut fallback_steam_appid: Option<String> = None;

    for entry in entries.flatten() {
        let fname = entry.file_name();
        if !fname.to_string_lossy().chars().all(|c| c.is_ascii_digit()) {
            continue;
        }
        let comm = fs::read_to_string(entry.path().join("comm"))
            .unwrap_or_default()
            .trim()
            .to_string();
        let comm_l = comm.to_lowercase();

        let cmdline_raw = fs::read_to_string(entry.path().join("cmdline")).unwrap_or_default();
        if cmdline_raw.is_empty() {
            continue;
        }
        let args: Vec<&str> = cmdline_raw.split('\0').filter(|s| !s.is_empty()).collect();
        let cmd_joined = args.join(" ");
        let cmd_l = cmd_joined.to_lowercase();

        // Ignore Steam client itself and browser helpers
        if comm_l == "steam" || comm_l.contains("steamwebhelper") || comm_l == "lutris" {
            continue;
        }

        // 1. Steam Game via steamapps/common/<GameFolder>/...
        if let Some(pos) = cmd_l.find("steamapps/common/") {
            let after = &cmd_joined[pos + "steamapps/common/".len()..];
            let game_folder = after.split(['/', '\\', ' ']).next().unwrap_or("");
            let gf_l = game_folder.to_lowercase();
            if !game_folder.is_empty()
                && !gf_l.starts_with("proton")
                && !gf_l.starts_with("steamlinuxruntime")
                && !gf_l.starts_with("steamworks")
                && !is_ignored_wine_helper(&comm_l)
            {
                return Some(format!("Steam: {game_folder}"));
            }
        }

        // 2. Steam Reaper launcher (fallback if game binary name is obscured)
        if comm_l == "reaper" && cmd_l.contains("steamlaunch") {
            if let Some(pos) = cmd_joined.find("AppId=") {
                let id: String = cmd_joined[pos + 6..]
                    .chars()
                    .take_while(|c| c.is_ascii_digit())
                    .collect();
                if !id.is_empty() {
                    fallback_steam_appid = Some(format!("Steam App #{id}"));
                }
            }
        }

        // 3. Wine / Proton / Lutris / Heroic / UMU / Gamescope game (.exe or wine-preloader)
        if comm_l == "gamescope" {
            return Some("Gamescope Oyunu".to_string());
        }
        if cmd_l.contains(".exe") && !is_ignored_wine_helper(&cmd_l) {
            // Find the .exe argument
            for arg in &args {
                let al = arg.to_lowercase();
                if al.ends_with(".exe") && !is_ignored_wine_helper(&al) {
                    let pretty = extract_pretty_name(arg);
                    if !pretty.is_empty() {
                        let prefix = if cmd_l.contains("lutris") {
                            "Lutris"
                        } else if cmd_l.contains("proton") {
                            "Proton"
                        } else {
                            "Wine"
                        };
                        return Some(format!("{prefix}: {pretty}"));
                    }
                }
            }
        }
        if (comm_l.contains("wine64-preload") || comm_l.contains("wine-preload"))
            && !is_ignored_wine_helper(&cmd_l)
        {
            return Some("Wine / Lutris Oyunu".to_string());
        }

        // 4. Optional user-specified extra apps (e.g., blender, godot)
        for (orig, needle) in &lower_extra {
            if (!comm_l.is_empty() && comm_l.contains(needle)) || cmd_l.contains(needle) {
                return Some(orig.clone());
            }
        }
    }

    fallback_steam_appid
}

/// Unified watcher for Idle RGB Off, Low-Battery Red Pulse, and Auto Game Mode (+ Auto HUD).
pub fn spawn_automation_watcher(
    app_handle: tauri::AppHandle,
    config: Arc<RwLock<AutomationConfig>>,
    runtime: Arc<AutomationRuntime>,
    lighting: Arc<RwLock<LightingConfig>>,
    power_store: Arc<Mutex<PowerProfilesStore>>,
) {
    tokio::spawn(async move {
        let mut last_activity = Instant::now();
        let mut prev_sig = read_input_activity_signature();
        let mut saved_lighting_before_game: Option<LightingConfig> = None;
        let mut game_active_prev: Option<String> = None;

        loop {
            tokio::time::sleep(Duration::from_secs(2)).await;

            let cfg = config.read().await.clone();

            // 1. Idle Detection
            let sig = read_input_activity_signature();
            if sig != prev_sig {
                prev_sig = sig;
                last_activity = Instant::now();
            }
            let idle_s = last_activity.elapsed().as_secs();
            runtime.idle_secs.store(idle_s as u32, Ordering::Relaxed);
            let is_idle = cfg.idle_off_enabled && idle_s >= cfg.idle_timeout_secs.max(15);
            runtime.is_idle.store(is_idle, Ordering::Relaxed);

            // 2. Low-Battery Red Pulse Check
            let (bat_pct, bat_status) = hardware::read_battery_quick();
            let low_bat = cfg.low_battery_rgb_enabled
                && bat_pct > 0
                && bat_pct <= cfg.low_battery_threshold
                && bat_status.eq_ignore_ascii_case("Discharging");
            runtime.low_battery_active.store(low_bat, Ordering::Relaxed);

            // 3. Auto Game Mode Detector (Steam / Proton / Lutris / Wine / Gamescope + extra)
            if cfg.game_mode_enabled {
                let detected = detect_running_game(&cfg.game_processes);
                if detected != game_active_prev {
                    if let Some(game_name) = &detected {
                        if game_active_prev.is_none() {
                            let cur_light = lighting.read().await.clone();
                            saved_lighting_before_game = Some(cur_light.clone());

                            let mut new_light = cur_light;
                            new_light.kbd_r = cfg.game_rgb_r;
                            new_light.kbd_g = cfg.game_rgb_g;
                            new_light.kbd_b = cfg.game_rgb_b;
                            new_light.kbd_effect = cfg.game_rgb_effect.clone();
                            *lighting.write().await = new_light;

                            let profile_opt = {
                                let mut store = power_store
                                    .lock()
                                    .unwrap_or_else(|e| e.into_inner());
                                let p = store
                                    .profiles
                                    .iter()
                                    .find(|p| p.id == cfg.game_profile_id)
                                    .cloned();
                                if p.is_some() {
                                    store.active_profile_id = Some(cfg.game_profile_id.clone());
                                    power::save_store(&store);
                                }
                                p
                            };
                            if let Some(p) = profile_opt {
                                let _ = power::apply_profile(&p);
                            }

                            if cfg.auto_hud_on_game {
                                let _ = crate::set_hud_overlay_visible(&app_handle, true);
                            }

                            let _ = crate::thermal::send_desktop_notification(
                                &format!("🎮 Oyun Algılandı: {game_name}"),
                                "Oyun güç profili, RGB ve sol üst HUD otomatik açıldı.",
                                false,
                            );
                        }
                    } else if game_active_prev.is_some() {
                        if let Some(prev_light) = saved_lighting_before_game.take() {
                            *lighting.write().await = prev_light;
                        }
                        let profile_opt = {
                            let mut store = power_store
                                .lock()
                                .unwrap_or_else(|e| e.into_inner());
                            let p = store
                                .profiles
                                .iter()
                                .find(|p| p.id == cfg.normal_profile_id)
                                .cloned();
                            if p.is_some() {
                                store.active_profile_id = Some(cfg.normal_profile_id.clone());
                                power::save_store(&store);
                            }
                            p
                        };
                        if let Some(p) = profile_opt {
                            let _ = power::apply_profile(&p);
                        }
                        if cfg.auto_hud_on_game {
                            let _ = crate::set_hud_overlay_visible(&app_handle, false);
                        }
                    }

                    *runtime.active_game.write().await = detected.clone();
                    game_active_prev = detected;
                }
            } else if game_active_prev.is_some() {
                game_active_prev = None;
                *runtime.active_game.write().await = None;
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_ppm_with_comments_and_ignores_black_letterbox() {
        let mut ppm = b"P6\n# grim screenshot\n2 1\n255\n".to_vec();
        // Pixel 1: near-black letterbox (ignored), Pixel 2: vivid red
        ppm.extend_from_slice(&[5, 5, 5, 220, 20, 20]);
        let (r, g, b) = parse_ppm_average_rgb(&ppm).unwrap();
        assert!(r > 220 && g < 20 && b < 20);
    }

    #[test]
    fn returns_dark_fallback_for_all_black_ppm() {
        let mut ppm = b"P6\n1 1\n255\n".to_vec();
        ppm.extend_from_slice(&[0, 0, 0]);
        assert_eq!(parse_ppm_average_rgb(&ppm), Some((18, 22, 32)));
    }

    #[test]
    fn rejects_invalid_ppm_magic() {
        assert_eq!(parse_ppm_average_rgb(b"P3\n1 1\n255\n255 0 0"), None);
        assert_eq!(parse_ppm_average_rgb(b"P6\n"), None);
    }
}
