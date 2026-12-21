mod effects;
mod hardware;

use hardware::{ControlsState, CpuStatTracker, LightingConfig, Telemetry};
use std::io::Write;
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, State, WindowEvent};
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
}

#[tauri::command]
fn get_telemetry(state: State<'_, AppState>) -> Telemetry {
    let mut tracker = state.cpu_tracker.lock().unwrap();
    hardware::read_telemetry(&mut tracker)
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
    let engine_arc = lighting_arc.clone();
    let tray_lighting_arc = lighting_arc.clone();
    let quit_sock_path = sock_path.clone();

    tauri::Builder::default()
        .manage(AppState {
            cpu_tracker: Mutex::new(CpuStatTracker::default()),
            lighting: lighting_arc,
        })
        .setup(move |app| {
            // Listen for secondary launch attempts and bring existing window to front
            if let Some(listener) = listener {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    for conn in listener.incoming().flatten() {
                        drop(conn);
                        show_main_window(&handle);
                    }
                });
            }

            // Start background RGB effect engine
            tauri::async_runtime::spawn(async move {
                effects::spawn_effect_engine(engine_arc);
            });

            if start_minimized {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.hide();
                }
            }

            // Build System Tray menu
            let show_i = MenuItem::with_id(app, "toggle", "Göster / Gizle", true, None::<&str>)?;
            let sep1 = PredefinedMenuItem::separator(app)?;
            let ef_static = MenuItem::with_id(app, "ef_static", "RGB: Sabit Renk", true, None::<&str>)?;
            let ef_breath = MenuItem::with_id(app, "ef_breathing", "RGB: Nefes Alma", true, None::<&str>)?;
            let ef_rainbow = MenuItem::with_id(app, "ef_rainbow", "RGB: Gökkuşağı", true, None::<&str>)?;
            let ef_pulse = MenuItem::with_id(app, "ef_cyber_pulse", "RGB: Cyber Pulse", true, None::<&str>)?;
            let ef_temp = MenuItem::with_id(app, "ef_temp_reactive", "RGB: Termal Tepki", true, None::<&str>)?;
            let sep2 = PredefinedMenuItem::separator(app)?;
            let quit_i = MenuItem::with_id(app, "quit", "Çıkış", true, None::<&str>)?;

            let menu = Menu::with_items(
                app,
                &[
                    &show_i,
                    &sep1,
                    &ef_static,
                    &ef_breath,
                    &ef_rainbow,
                    &ef_pulse,
                    &ef_temp,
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
                    "ef_static" => switch_effect_from_tray(tray_lighting_arc.clone(), "static"),
                    "ef_breathing" => switch_effect_from_tray(tray_lighting_arc.clone(), "breathing"),
                    "ef_rainbow" => switch_effect_from_tray(tray_lighting_arc.clone(), "rainbow"),
                    "ef_cyber_pulse" => switch_effect_from_tray(tray_lighting_arc.clone(), "cyber_pulse"),
                    "ef_temp_reactive" => switch_effect_from_tray(tray_lighting_arc.clone(), "temp_reactive"),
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
                // Keep running in system tray so RGB effects stay alive
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_telemetry,
            get_controls,
            get_lighting,
            set_lighting,
            set_control,
            set_charge_type,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
