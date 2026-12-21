use crate::audio::AudioReactiveState;
use crate::hardware::{self, LightingConfig};
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::RwLock;

fn hsv_to_rgb(h: f32, s: f32, v: f32) -> (u8, u8, u8) {
    let h = ((h % 360.0) + 360.0) % 360.0;
    let c = v * s;
    let x = c * (1.0 - (((h / 60.0) % 2.0) - 1.0).abs());
    let m = v - c;
    let (r, g, b) = match h as u32 {
        0..=59 => (c, x, 0.0),
        60..=119 => (x, c, 0.0),
        120..=179 => (0.0, c, x),
        180..=239 => (0.0, x, c),
        240..=299 => (x, 0.0, c),
        _ => (c, 0.0, x),
    };
    (
        ((r + m) * 255.0).round() as u8,
        ((g + m) * 255.0).round() as u8,
        ((b + m) * 255.0).round() as u8,
    )
}

fn lerp(a: f32, b: f32, t: f32) -> u8 {
    (a + (b - a) * t.clamp(0.0, 1.0)).round() as u8
}

fn temp_to_rgb(temp: f32) -> (u8, u8, u8) {
    if temp <= 45.0 {
        (66, 245, 227) // Cyan
    } else if temp <= 70.0 {
        let t = (temp - 45.0) / 25.0;
        (lerp(66.0, 245.0, t), lerp(245.0, 158.0, t), lerp(227.0, 11.0, t))
    } else {
        let t = ((temp - 70.0) / 20.0).min(1.0);
        (lerp(245.0, 239.0, t), lerp(158.0, 35.0, t), lerp(11.0, 60.0, t))
    }
}

pub fn spawn_effect_engine(
    lighting_state: Arc<RwLock<LightingConfig>>,
    audio_state: Arc<AudioReactiveState>,
) {
    tokio::spawn(async move {
        let mut phase: f32 = 0.0;
        let mut last_static_sig: Option<(u8, u8, u8, u8)> = None;

        loop {
            let cfg = lighting_state.read().await.clone();
            let speed_mult = (cfg.kbd_speed.clamp(1, 10) as f32) * 0.28;
            let is_audio = cfg.kbd_effect == "audio_reactive";
            audio_state.active.store(is_audio, Ordering::Relaxed);

            match cfg.kbd_effect.as_str() {
                "static" => {
                    let sig = (cfg.kbd_r, cfg.kbd_g, cfg.kbd_b, cfg.kbd_brightness);
                    if last_static_sig != Some(sig) {
                        let _ = hardware::write_kbd_rgb(
                            cfg.kbd_r,
                            cfg.kbd_g,
                            cfg.kbd_b,
                            cfg.kbd_brightness,
                        );
                        last_static_sig = Some(sig);
                    }
                    tokio::time::sleep(Duration::from_millis(120)).await;
                }
                "breathing" => {
                    last_static_sig = None;
                    phase = (phase + 0.045 * speed_mult) % (std::f32::consts::TAU);
                    let wave = 0.14 + 0.86 * (0.5 * (1.0 + phase.sin()));
                    let r = (cfg.kbd_r as f32 * wave).round() as u8;
                    let g = (cfg.kbd_g as f32 * wave).round() as u8;
                    let b = (cfg.kbd_b as f32 * wave).round() as u8;
                    let _ = hardware::write_kbd_rgb(r, g, b, cfg.kbd_brightness);
                    tokio::time::sleep(Duration::from_millis(55)).await;
                }
                "rainbow" => {
                    last_static_sig = None;
                    phase = (phase + 2.4 * speed_mult) % 360.0;
                    let (r, g, b) = hsv_to_rgb(phase, 0.92, 1.0);
                    let _ = hardware::write_kbd_rgb(r, g, b, cfg.kbd_brightness);
                    tokio::time::sleep(Duration::from_millis(55)).await;
                }
                "cyber_pulse" => {
                    last_static_sig = None;
                    phase = (phase + 0.05 * speed_mult) % (std::f32::consts::TAU);
                    let t = 0.5 * (1.0 + phase.sin());
                    let r = lerp(cfg.kbd_r as f32, cfg.kbd_secondary_r as f32, t);
                    let g = lerp(cfg.kbd_g as f32, cfg.kbd_secondary_g as f32, t);
                    let b = lerp(cfg.kbd_b as f32, cfg.kbd_secondary_b as f32, t);
                    let _ = hardware::write_kbd_rgb(r, g, b, cfg.kbd_brightness);
                    tokio::time::sleep(Duration::from_millis(55)).await;
                }
                "temp_reactive" => {
                    last_static_sig = None;
                    let temp = hardware::read_cpu_temp_uniwill();
                    let (r, g, b) = temp_to_rgb(temp);
                    let _ = hardware::write_kbd_rgb(r, g, b, cfg.kbd_brightness);
                    tokio::time::sleep(Duration::from_millis(400)).await;
                }
                "audio_reactive" => {
                    last_static_sig = None;
                    let raw = audio_state.get_level();
                    let sensitivity = 0.55 + (cfg.kbd_speed.clamp(1, 10) as f32) * 0.14;
                    let beat = (raw * sensitivity).clamp(0.0, 1.0);
                    let intensity = 0.10 + 0.90 * beat;
                    let mix = beat.powf(1.35);
                    let base_r = lerp(cfg.kbd_r as f32, cfg.kbd_secondary_r as f32, mix) as f32;
                    let base_g = lerp(cfg.kbd_g as f32, cfg.kbd_secondary_g as f32, mix) as f32;
                    let base_b = lerp(cfg.kbd_b as f32, cfg.kbd_secondary_b as f32, mix) as f32;
                    let r = (base_r * intensity).round() as u8;
                    let g = (base_g * intensity).round() as u8;
                    let b = (base_b * intensity).round() as u8;
                    let _ = hardware::write_kbd_rgb(r, g, b, cfg.kbd_brightness);
                    tokio::time::sleep(Duration::from_millis(33)).await;
                }
                _ => {
                    tokio::time::sleep(Duration::from_millis(150)).await;
                }
            }
        }
    });
}

fn gui_is_running() -> bool {
    if let Ok(entries) = std::fs::read_dir("/run/user") {
        for entry in entries.flatten() {
            let sock = entry.path().join("thunderobot-cc.sock");
            if sock.exists() {
                return true;
            }
        }
    }
    std::path::Path::new("/tmp/thunderobot-cc.sock").exists()
}

pub fn run_headless_daemon(config_override: Option<String>) {
    let cfg_path = config_override
        .map(std::path::PathBuf::from)
        .unwrap_or_else(hardware::config_path);

    let mut phase: f32 = 0.0;
    let mut last_static_sig: Option<(u8, u8, u8, u8)> = None;

    loop {
        // Yield LED control automatically while the GUI tray app is running
        if gui_is_running() {
            last_static_sig = None;
            std::thread::sleep(Duration::from_millis(800));
            continue;
        }

        let cfg = std::fs::read_to_string(&cfg_path)
            .ok()
            .and_then(|raw| serde_json::from_str::<LightingConfig>(&raw).ok())
            .unwrap_or_default();

        let speed_mult = (cfg.kbd_speed.clamp(1, 10) as f32) * 0.28;

        match cfg.kbd_effect.as_str() {
            "static" => {
                let sig = (cfg.kbd_r, cfg.kbd_g, cfg.kbd_b, cfg.kbd_brightness);
                if last_static_sig != Some(sig) {
                    let _ = hardware::write_kbd_rgb(
                        cfg.kbd_r,
                        cfg.kbd_g,
                        cfg.kbd_b,
                        cfg.kbd_brightness,
                    );
                    last_static_sig = Some(sig);
                }
                std::thread::sleep(Duration::from_millis(500));
            }
            "breathing" | "audio_reactive" => {
                last_static_sig = None;
                phase = (phase + 0.045 * speed_mult) % (std::f32::consts::TAU);
                let wave = 0.14 + 0.86 * (0.5 * (1.0 + phase.sin()));
                let r = (cfg.kbd_r as f32 * wave).round() as u8;
                let g = (cfg.kbd_g as f32 * wave).round() as u8;
                let b = (cfg.kbd_b as f32 * wave).round() as u8;
                let _ = hardware::write_kbd_rgb(r, g, b, cfg.kbd_brightness);
                std::thread::sleep(Duration::from_millis(55));
            }
            "rainbow" => {
                last_static_sig = None;
                phase = (phase + 2.4 * speed_mult) % 360.0;
                let (r, g, b) = hsv_to_rgb(phase, 0.92, 1.0);
                let _ = hardware::write_kbd_rgb(r, g, b, cfg.kbd_brightness);
                std::thread::sleep(Duration::from_millis(55));
            }
            "cyber_pulse" => {
                last_static_sig = None;
                phase = (phase + 0.05 * speed_mult) % (std::f32::consts::TAU);
                let t = 0.5 * (1.0 + phase.sin());
                let r = lerp(cfg.kbd_r as f32, cfg.kbd_secondary_r as f32, t);
                let g = lerp(cfg.kbd_g as f32, cfg.kbd_secondary_g as f32, t);
                let b = lerp(cfg.kbd_b as f32, cfg.kbd_secondary_b as f32, t);
                let _ = hardware::write_kbd_rgb(r, g, b, cfg.kbd_brightness);
                std::thread::sleep(Duration::from_millis(55));
            }
            "temp_reactive" => {
                last_static_sig = None;
                let temp = hardware::read_cpu_temp_uniwill();
                let (r, g, b) = temp_to_rgb(temp);
                let _ = hardware::write_kbd_rgb(r, g, b, cfg.kbd_brightness);
                std::thread::sleep(Duration::from_millis(400));
            }
            _ => {
                std::thread::sleep(Duration::from_millis(300));
            }
        }
    }
}
