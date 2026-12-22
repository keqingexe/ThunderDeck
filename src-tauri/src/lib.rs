mod audio;
mod automation;
mod ec;
mod effects;
mod hardware;
mod hud;
mod layer_shell;
mod monitor;
mod power;
mod thermal;

use audio::{AudioBands, AudioReactiveState};
use automation::{AutomationConfig, AutomationRuntime, AutomationRuntimeStatus};
use ec::FanBoostStatus;
use hardware::{ControlsState, CpuStatTracker, LightingConfig, Telemetry};
use hud::{FpsInfo, HudConfig};
use monitor::{ProcessMonitor, ProcessSnapshot, SessionHistory, SessionHistoryReport};
use power::{PowerLiveStatus, PowerProfile, PowerProfilesStore};
use std::io::Write;
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use thermal::ThermalAlertConfig;
use tokio::sync::RwLock;

fn single_instance_socket_path() -> PathBuf {
    if let Ok(dir) = std::env::var("XDG_RUNTIME_DIR") {
        PathBuf::from(dir).join("thunderobot-cc.sock")
    } else {
        PathBuf::from("/tmp/thunderobot-cc.sock")
    }
}

fn show_main_window(app: &tauri::AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
}

struct AppState {
    cpu_tracker: Mutex<CpuStatTracker>,
    lighting: Arc<RwLock<LightingConfig>>,
    audio: Arc<AudioReactiveState>,
    thermal: Arc<RwLock<ThermalAlertConfig>>,
    power_store: Arc<Mutex<PowerProfilesStore>>,
    auto_config: Arc<RwLock<AutomationConfig>>,
    auto_runtime: Arc<AutomationRuntime>,
    hud_config: Arc<RwLock<HudConfig>>,
    history: Mutex<SessionHistory>,
    process_monitor: Mutex<ProcessMonitor>,
}

#[tauri::command]
fn get_telemetry(state: State<'_, AppState>) -> Telemetry {
    let t = {
        let mut tracker = state
            .cpu_tracker
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        hardware::read_telemetry(&mut tracker)
    };
    if let Ok(mut hist) = state.history.lock() {
        hist.maybe_record(
            t.cpu_temp,
            t.gpu_temp,
            t.cpu_usage,
            t.gpu_usage,
            t.gpu_power_w,
            t.fan1_rpm,
            t.fan2_rpm,
            t.ram_used_mb,
        );
    }
    t
}

#[tauri::command]
fn get_controls() -> ControlsState {
    hardware::read_controls()
}

#[tauri::command]
async fn get_lighting(state: State<'_, AppState>) -> Result<LightingConfig, String> {
    Ok(state.lighting.read().await.clone())
}

#[tauri::command]
async fn set_lighting(
    config: LightingConfig,
    state: State<'_, AppState>,
) -> Result<LightingConfig, String> {
    if config.kbd_effect == "static" {
        hardware::write_kbd_rgb(
            config.kbd_r,
            config.kbd_g,
            config.kbd_b,
            config.kbd_brightness,
        )?;
    }
    if config.status_available {
        let _ = hardware::write_status_rgb(
            config.status_r,
            config.status_g,
            config.status_b,
            config.status_brightness,
        );
    }
    hardware::save_lighting_config(&config);
    let mut lock = state.lighting.write().await;
    *lock = config.clone();
    Ok(config)
}

#[tauri::command]
fn set_control(key: String, value: String) -> Result<ControlsState, String> {
    hardware::write_control(&key, &value)?;
    Ok(hardware::read_controls())
}

#[tauri::command]
fn set_charge_type(mode: String) -> Result<(), String> {
    hardware::write_charge_type(&mode)
}

#[tauri::command]
fn get_audio_level(state: State<'_, AppState>) -> f32 {
    state.audio.get_level()
}

#[tauri::command]
fn get_audio_bands(state: State<'_, AppState>) -> AudioBands {
    state.audio.get_bands()
}

#[tauri::command]
async fn get_automation_config(state: State<'_, AppState>) -> Result<AutomationConfig, String> {
    Ok(state.auto_config.read().await.clone())
}

#[tauri::command]
async fn set_automation_config(
    config: AutomationConfig,
    state: State<'_, AppState>,
) -> Result<AutomationConfig, String> {
    automation::save_config(&config);
    let mut lock = state.auto_config.write().await;
    *lock = config.clone();
    Ok(config)
}

#[tauri::command]
async fn get_automation_status(
    state: State<'_, AppState>,
) -> Result<AutomationRuntimeStatus, String> {
    Ok(state.auto_runtime.status().await)
}

#[tauri::command]
fn test_notification_flash(state: State<'_, AppState>) {
    state.auto_runtime.trigger_notification_flash();
}

#[tauri::command]
fn get_session_history(state: State<'_, AppState>) -> SessionHistoryReport {
    state
        .history
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .report()
}

#[tauri::command]
fn clear_session_history(state: State<'_, AppState>) {
    state
        .history
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .clear();
}

#[tauri::command]
fn get_processes(state: State<'_, AppState>) -> ProcessSnapshot {
    let (rx, tx) = {
        let mut tracker = state
            .cpu_tracker
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        tracker.read_net_kbps()
    };
    state
        .process_monitor
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .snapshot(rx, tx)
}

#[tauri::command]
fn kill_process(pid: u32) -> Result<(), String> {
    monitor::kill_process(pid)
}

#[tauri::command]
fn get_hud_visible(app: tauri::AppHandle) -> bool {
    app.get_webview_window("hud")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false)
}

fn active_hyprland_monitor_size() -> (i32, i32) {
    let fallback = (1920, 1080);
    let Ok(out) = std::process::Command::new("hyprctl")
        .args(["monitors", "-j"])
        .output()
    else {
        return fallback;
    };
    if !out.status.success() {
        return fallback;
    }
    let Ok(monitors) = serde_json::from_slice::<serde_json::Value>(&out.stdout) else {
        return fallback;
    };
    let Some(arr) = monitors.as_array() else {
        return fallback;
    };
    let chosen = arr
        .iter()
        .find(|m| m.get("focused").and_then(|v| v.as_bool()) == Some(true))
        .or_else(|| arr.first());
    if let Some(mon) = chosen {
        let w = mon.get("width").and_then(|v| v.as_i64()).unwrap_or(1920) as f64;
        let h = mon.get("height").and_then(|v| v.as_i64()).unwrap_or(1080) as f64;
        let scale = mon.get("scale").and_then(|v| v.as_f64()).unwrap_or(1.0).max(0.5);
        return ((w / scale).round() as i32, (h / scale).round() as i32);
    }
    fallback
}

fn compute_hyprland_hud_rect(cfg: &HudConfig) -> (i32, i32, i32, i32) {
    let (w, h) = cfg.window_size();
    let (mon_w, mon_h) = active_hyprland_monitor_size();
    let mx = cfg.margin_x.max(0);
    let my = cfg.margin_y.max(0);
    let is_top = !cfg.position.starts_with("bottom");
    let is_left = !cfg.position.ends_with("right");

    let x = if is_left { mx } else { (mon_w - w - mx).max(0) };
    let y = if is_top { my } else { (mon_h - h - my).max(0) };
    (x, y, w, h)
}

fn apply_hyprland_hud_rules(cfg: &HudConfig) {
    // Inject live Hyprland rules (supports both Hyprland <=0.52 windowrulev2 and >=0.53 windowrule)
    let (x, y, w, h) = compute_hyprland_hud_rect(cfg);
    let size_v2 = format!("size {w} {h}, title:^(Thunderobot HUD)$");
    let move_v2 = format!("move {x} {y}, title:^(Thunderobot HUD)$");
    let rules_v2 = [
        "float, title:^(Thunderobot HUD)$",
        "pin, title:^(Thunderobot HUD)$",
        "nofocus, title:^(Thunderobot HUD)$",
        "noborder, title:^(Thunderobot HUD)$",
        "noshadow, title:^(Thunderobot HUD)$",
        size_v2.as_str(),
        move_v2.as_str(),
    ];
    for r in rules_v2 {
        let _ = std::process::Command::new("hyprctl")
            .args(["keyword", "windowrulev2", r])
            .output();
    }
    let size_new = format!("match:title ^(Thunderobot HUD)$, size {w} {h}");
    let move_new = format!("match:title ^(Thunderobot HUD)$, move {x} {y}");
    let rules_new = [
        "match:title ^(Thunderobot HUD)$, float on",
        "match:title ^(Thunderobot HUD)$, pin on",
        "match:title ^(Thunderobot HUD)$, no_focus on",
        "match:title ^(Thunderobot HUD)$, border_size 0",
        "match:title ^(Thunderobot HUD)$, no_shadow on",
        size_new.as_str(),
        move_new.as_str(),
    ];
    for r in rules_new {
        let _ = std::process::Command::new("hyprctl")
            .args(["keyword", "windowrule", r])
            .output();
    }
}

fn find_hud_hyprland_address() -> Option<String> {
    let out = std::process::Command::new("hyprctl")
        .args(["clients", "-j"])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let clients: serde_json::Value = serde_json::from_slice(&out.stdout).ok()?;
    for c in clients.as_array()? {
        if c.get("title").and_then(|v| v.as_str()) == Some("Thunderobot HUD") {
            if let Some(addr) = c.get("address").and_then(|v| v.as_str()) {
                return Some(addr.to_string());
            }
        }
    }
    None
}

fn snap_hyprland_hud_position(cfg: HudConfig) {
    std::thread::spawn(move || {
        let (x, y, w, h) = compute_hyprland_hud_rect(&cfg);
        for delay_ms in [100u64, 260u64, 500u64] {
            std::thread::sleep(std::time::Duration::from_millis(delay_ms));
            if let Some(addr) = find_hud_hyprland_address() {
                let batch = format!(
                    "dispatch setfloating address:{addr}; dispatch resizewindowpixel exact {w} {h},address:{addr}; dispatch movewindowpixel exact {x} {y},address:{addr}; dispatch pin address:{addr}"
                );
                let _ = std::process::Command::new("hyprctl")
                    .args(["--batch", &batch])
                    .output();
            }
        }
    });
}

#[tauri::command]
fn get_live_fps() -> FpsInfo {
    hud::read_live_fps()
}

#[tauri::command]
fn get_fan_boost_status() -> FanBoostStatus {
    ec::get_fan_boost_status()
}

#[tauri::command]
fn set_fan_boost(enabled: bool) -> Result<FanBoostStatus, String> {
    ec::set_fan_boost(enabled)
}

#[tauri::command]
async fn get_hud_config(state: State<'_, AppState>) -> Result<HudConfig, String> {
    Ok(state.hud_config.read().await.clone())
}

#[tauri::command]
async fn set_hud_config(
    config: HudConfig,
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<HudConfig, String> {
    hud::save_config(&config);
    {
        let mut lock = state.hud_config.write().await;
        *lock = config.clone();
    }
    let _ = app.emit("hud-config-updated", &config);

    if let Some(win) = app.get_webview_window("hud") {
        let (w, h) = config.window_size();
        let mut updated_layer_shell = false;
        if let Ok(gtk_win) = win.gtk_window() {
            use gtk::prelude::{GtkWindowExt, WidgetExt};
            gtk_win.set_size_request(w, h);
            gtk_win.resize(w, h);
            updated_layer_shell = layer_shell::update_hud_layer_position(
                &gtk_win,
                &config.position,
                config.margin_x,
                config.margin_y,
            );
        } else {
            let _ = win.set_size(tauri::LogicalSize::new(w as f64, h as f64));
        }
        if !updated_layer_shell {
            apply_hyprland_hud_rules(&config);
            snap_hyprland_hud_position(config.clone());
        }
    }
    Ok(config)
}

pub fn set_hud_overlay_visible(app: &tauri::AppHandle, show: bool) -> Result<bool, String> {
    let cfg = hud::load_config();
    let (w, h) = cfg.window_size();

    if let Some(win) = app.get_webview_window("hud") {
        if show {
            let mut updated_layer_shell = false;
            if let Ok(gtk_win) = win.gtk_window() {
                use gtk::prelude::WidgetExt;
                gtk_win.set_size_request(w, h);
                updated_layer_shell = layer_shell::update_hud_layer_position(
                    &gtk_win,
                    &cfg.position,
                    cfg.margin_x,
                    cfg.margin_y,
                );
            }
            let _ = win.show();
            let _ = win.set_ignore_cursor_events(true);
            if !updated_layer_shell {
                snap_hyprland_hud_position(cfg);
            }
        } else {
            let _ = win.hide();
        }
        return Ok(show);
    }

    if !show {
        return Ok(false);
    }

    // Build hidden first so gtk-layer-shell can attach OVERLAY + corner anchor before GTK realizes it
    let win = WebviewWindowBuilder::new(app, "hud", WebviewUrl::App("index.html?mode=hud".into()))
        .title("Thunderobot HUD")
        .inner_size(w as f64, h as f64)
        .position(cfg.margin_x as f64, cfg.margin_y as f64)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .focused(false)
        .shadow(false)
        .visible(false)
        .build()
        .map_err(|e| format!("HUD penceresi açılamadı: {e}"))?;

    let mut used_layer_shell = false;
    if let Ok(gtk_win) = win.gtk_window() {
        use gtk::prelude::WidgetExt;
        gtk_win.set_size_request(w, h);
        used_layer_shell = layer_shell::configure_hud_as_overlay(
            &gtk_win,
            &cfg.position,
            cfg.margin_x,
            cfg.margin_y,
        );
    }

    if !used_layer_shell {
        apply_hyprland_hud_rules(&cfg);
    }

    let _ = win.show();
    let _ = win.set_ignore_cursor_events(true);

    if !used_layer_shell {
        snap_hyprland_hud_position(cfg);
    }
    Ok(true)
}

#[tauri::command]
fn toggle_hud_overlay(app: tauri::AppHandle, show: Option<bool>) -> Result<bool, String> {
    let currently_visible = app
        .get_webview_window("hud")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false);
    let target = show.unwrap_or(!currently_visible);
    set_hud_overlay_visible(&app, target)
}

#[tauri::command]
async fn get_thermal_config(state: State<'_, AppState>) -> Result<ThermalAlertConfig, String> {
    Ok(state.thermal.read().await.clone())
}

#[tauri::command]
async fn set_thermal_config(
    config: ThermalAlertConfig,
    state: State<'_, AppState>,
) -> Result<ThermalAlertConfig, String> {
    thermal::save_config(&config);
    let mut lock = state.thermal.write().await;
    *lock = config.clone();
    Ok(config)
}

#[tauri::command]
fn test_thermal_notification() -> Result<(), String> {
    thermal::send_desktop_notification(
        "🔥 Thunderobot Termal Test",
        "Masaüstü termal uyarı sistemi aktif! CPU/GPU eşiği geçerse buradan anında bildirim alacaksın.",
        false,
    )
}

#[tauri::command]
fn get_power_profiles(state: State<'_, AppState>) -> PowerProfilesStore {
    state
        .power_store
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .clone()
}

#[tauri::command]
fn get_power_live_status() -> PowerLiveStatus {
    power::read_live_status()
}

#[tauri::command]
fn save_power_profile(
    profile: PowerProfile,
    state: State<'_, AppState>,
) -> Result<PowerProfilesStore, String> {
    let mut store = state
        .power_store
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    if let Some(existing) = store.profiles.iter_mut().find(|p| p.id == profile.id) {
        *existing = profile;
    } else {
        store.profiles.push(profile);
    }
    power::save_store(&store);
    Ok(store.clone())
}

#[tauri::command]
fn delete_power_profile(
    id: String,
    state: State<'_, AppState>,
) -> Result<PowerProfilesStore, String> {
    let mut store = state
        .power_store
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    if let Some(p) = store.profiles.iter().find(|p| p.id == id) {
        if p.builtin {
            return Err("Varsayılan profiller silinemez (düzenleyebilirsin)".to_string());
        }
    }
    store.profiles.retain(|p| p.id != id);
    if store.active_profile_id.as_deref() == Some(id.as_str()) {
        store.active_profile_id = store.profiles.first().map(|p| p.id.clone());
    }
    power::save_store(&store);
    Ok(store.clone())
}

#[tauri::command]
async fn apply_power_profile(
    id: String,
    state: State<'_, AppState>,
) -> Result<PowerProfilesStore, String> {
    let profile = {
        let store = state
            .power_store
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        store
            .profiles
            .iter()
            .find(|p| p.id == id)
            .cloned()
            .ok_or_else(|| format!("Profil bulunamadı: {id}"))?
    };

    power::apply_profile(&profile)?;

    if let Some(ef) = &profile.rgb_effect {
        if !ef.is_empty() && ef != "keep" {
            let mut lock = state.lighting.write().await;
            lock.kbd_effect = ef.clone();
            hardware::save_lighting_config(&lock);
        }
    }

    let mut store = state
        .power_store
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    store.active_profile_id = Some(profile.id);
    power::save_store(&store);
    Ok(store.clone())
}

fn toggle_main_window(app: &tauri::AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        if win.is_visible().unwrap_or(false) {
            let _ = win.hide();
        } else {
            let _ = win.show();
            let _ = win.unminimize();
            let _ = win.set_focus();
        }
    }
}

fn switch_effect_from_tray(lighting: Arc<RwLock<LightingConfig>>, effect: &'static str) {
    tauri::async_runtime::spawn(async move {
        let mut lock = lighting.write().await;
        lock.kbd_effect = effect.to_string();
        hardware::save_lighting_config(&lock);
    });
}

pub fn run_daemon(config_override: Option<String>) {
    effects::run_headless_daemon(config_override);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let sock_path = single_instance_socket_path();

    // If an instance is already running, ask it to show its window and exit immediately
    if let Ok(mut stream) = UnixStream::connect(&sock_path) {
        let _ = stream.write_all(b"SHOW\n");
        return;
    }
    let _ = std::fs::remove_file(&sock_path);
    let listener = UnixListener::bind(&sock_path).ok();

    let start_minimized = std::env::args().any(|a| a == "--minimized");
    let initial_lighting = hardware::load_lighting_config();
    let lighting_arc = Arc::new(RwLock::new(initial_lighting));
    let audio_arc = Arc::new(AudioReactiveState::default());
    let thermal_arc = Arc::new(RwLock::new(thermal::load_config()));
    let power_store_arc = Arc::new(Mutex::new(power::load_store()));
    let auto_config_arc = Arc::new(RwLock::new(automation::load_config()));
    let auto_runtime_arc = Arc::new(AutomationRuntime::default());
    let hud_config_arc = Arc::new(RwLock::new(hud::load_config()));

    let engine_lighting_arc = lighting_arc.clone();
    let engine_audio_arc = audio_arc.clone();
    let engine_auto_cfg = auto_config_arc.clone();
    let engine_auto_rt = auto_runtime_arc.clone();

    let monitor_audio_arc = audio_arc.clone();
    let monitor_thermal_arc = thermal_arc.clone();
    let ambilight_rt = auto_runtime_arc.clone();
    let notif_cfg = auto_config_arc.clone();
    let notif_rt = auto_runtime_arc.clone();
    let watcher_cfg = auto_config_arc.clone();
    let watcher_rt = auto_runtime_arc.clone();
    let watcher_light = lighting_arc.clone();
    let watcher_power = power_store_arc.clone();

    let tray_lighting_arc = lighting_arc.clone();
    let quit_sock_path = sock_path.clone();

    tauri::Builder::default()
        .manage(AppState {
            cpu_tracker: Mutex::new(CpuStatTracker::default()),
            lighting: lighting_arc,
            audio: audio_arc,
            thermal: thermal_arc,
            power_store: power_store_arc,
            auto_config: auto_config_arc,
            auto_runtime: auto_runtime_arc,
            hud_config: hud_config_arc,
            history: Mutex::new(SessionHistory::default()),
            process_monitor: Mutex::new(ProcessMonitor::default()),
        })
        .setup(move |app| {
            // Listen for secondary launch attempts and bring existing window to front
            if let Some(listener) = listener {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    use std::io::Read;
                    for mut conn in listener.incoming().flatten() {
                        let _ = conn.set_read_timeout(Some(std::time::Duration::from_millis(200)));
                        let mut buf = [0u8; 32];
                        let n = conn.read(&mut buf).unwrap_or(0);
                        let msg = std::str::from_utf8(&buf[..n]).unwrap_or("").trim();
                        if msg == "PING" {
                            continue;
                        }
                        show_main_window(&handle);
                    }
                });
            }

            // Start PipeWire audio monitor, Ambilight sampler, and D-Bus notification watcher
            audio::spawn_audio_monitor(monitor_audio_arc);
            automation::spawn_ambilight_worker(ambilight_rt);
            automation::spawn_notification_watcher(notif_cfg, notif_rt);

            // Start background RGB effect engine + thermal alert monitor + automation watcher
            let watcher_app_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                effects::spawn_effect_engine(
                    engine_lighting_arc,
                    engine_audio_arc,
                    engine_auto_cfg,
                    engine_auto_rt,
                );
                thermal::spawn_thermal_monitor(monitor_thermal_arc);
                automation::spawn_automation_watcher(
                    watcher_app_handle,
                    watcher_cfg,
                    watcher_rt,
                    watcher_light,
                    watcher_power,
                );
            });

            if start_minimized {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.hide();
                }
            }

            // Build System Tray menu
            let show_i = MenuItem::with_id(app, "toggle", "Göster / Gizle", true, None::<&str>)?;
            let hud_i = MenuItem::with_id(app, "toggle_hud", "Oyun HUD Aç / Kapa", true, None::<&str>)?;
            let sep1 = PredefinedMenuItem::separator(app)?;
            let ef_static = MenuItem::with_id(app, "ef_static", "RGB: Sabit Renk", true, None::<&str>)?;
            let ef_breath = MenuItem::with_id(app, "ef_breathing", "RGB: Nefes Alma", true, None::<&str>)?;
            let ef_rainbow = MenuItem::with_id(app, "ef_rainbow", "RGB: Gökkuşağı", true, None::<&str>)?;
            let ef_pulse = MenuItem::with_id(app, "ef_cyber_pulse", "RGB: Cyber Pulse", true, None::<&str>)?;
            let ef_temp = MenuItem::with_id(app, "ef_temp_reactive", "RGB: Termal Tepki", true, None::<&str>)?;
            let ef_ambi = MenuItem::with_id(app, "ef_ambilight", "RGB: Ekran Ambilight", true, None::<&str>)?;
            let ef_audio = MenuItem::with_id(app, "ef_audio_reactive", "RGB: Müzik Bas (PipeWire)", true, None::<&str>)?;
            let sep2 = PredefinedMenuItem::separator(app)?;
            let quit_i = MenuItem::with_id(app, "quit", "Çıkış", true, None::<&str>)?;

            let menu = Menu::with_items(
                app,
                &[
                    &show_i,
                    &hud_i,
                    &sep1,
                    &ef_static,
                    &ef_breath,
                    &ef_rainbow,
                    &ef_pulse,
                    &ef_temp,
                    &ef_ambi,
                    &ef_audio,
                    &sep2,
                    &quit_i,
                ],
            )?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("Thunderobot Control Center")
                .show_menu_on_left_click(false)
                .on_menu_event(move |app, event| match event.id.as_ref() {
                    "toggle" => toggle_main_window(app),
                    "toggle_hud" => {
                        let _ = toggle_hud_overlay(app.clone(), None);
                    }
                    "ef_static" => switch_effect_from_tray(tray_lighting_arc.clone(), "static"),
                    "ef_breathing" => switch_effect_from_tray(tray_lighting_arc.clone(), "breathing"),
                    "ef_rainbow" => switch_effect_from_tray(tray_lighting_arc.clone(), "rainbow"),
                    "ef_cyber_pulse" => switch_effect_from_tray(tray_lighting_arc.clone(), "cyber_pulse"),
                    "ef_temp_reactive" => switch_effect_from_tray(tray_lighting_arc.clone(), "temp_reactive"),
                    "ef_ambilight" => switch_effect_from_tray(tray_lighting_arc.clone(), "ambilight"),
                    "ef_audio_reactive" => switch_effect_from_tray(tray_lighting_arc.clone(), "audio_reactive"),
                    "quit" => {
                        let _ = std::fs::remove_file(&quit_sock_path);
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        toggle_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }

            let _tray = tray_builder.build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    // Keep running in system tray so RGB effects stay alive
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_telemetry,
            get_controls,
            get_lighting,
            set_lighting,
            set_control,
            set_charge_type,
            get_audio_level,
            get_audio_bands,
            get_thermal_config,
            set_thermal_config,
            test_thermal_notification,
            get_power_profiles,
            get_power_live_status,
            save_power_profile,
            delete_power_profile,
            apply_power_profile,
            get_automation_config,
            set_automation_config,
            get_automation_status,
            test_notification_flash,
            get_session_history,
            clear_session_history,
            get_processes,
            kill_process,
            get_hud_visible,
            toggle_hud_overlay,
            get_hud_config,
            set_hud_config,
            get_live_fps,
            get_fan_boost_status,
            set_fan_boost,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
