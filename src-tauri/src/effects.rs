use crate::audio::AudioReactiveState;
use crate::automation::{AutomationConfig, AutomationRuntime};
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
    auto_config: Arc<RwLock<AutomationConfig>>,
    auto_runtime: Arc<AutomationRuntime>,
) {
    tokio::spawn(async move {
        let mut phase: f32 = 0.0;
        let mut last_static_sig: Option<(u8, u8, u8, u8)> = None;
        let mut was_idle = false;

        // Float-space exponential smoother for silky transitions (no sudden step jumps)
        let mut smooth_r: f32 = 66.0;
        let mut smooth_g: f32 = 245.0;
        let mut smooth_b: f32 = 227.0;

        // ~33ms (~30 FPS) paced cleanly for Uniwill EC's async queue
        const FRAME_MS: u64 = 33;
        const DT_SCALE: f32 = 33.0 / 55.0;

        let apply_smoothed = |sr: &mut f32,
                              sg: &mut f32,
                              sb: &mut f32,
                              tr: f32,
                              tg: f32,
                              tb: f32,
                              alpha: f32,
                              bri: u8| {
            *sr += (tr - *sr) * alpha;
            *sg += (tg - *sg) * alpha;
            *sb += (tb - *sb) * alpha;
            let _ = hardware::write_kbd_rgb(
                sr.round().clamp(0.0, 255.0) as u8,
                sg.round().clamp(0.0, 255.0) as u8,
                sb.round().clamp(0.0, 255.0) as u8,
                bri,
            );
        };

        loop {
            let cfg = lighting_state.read().await.clone();
            let auto_cfg = auto_config.read().await.clone();
            let speed_mult = (cfg.kbd_speed.clamp(1, 10) as f32) * 0.28;

            let is_audio =
                cfg.kbd_effect == "audio_reactive" || cfg.kbd_effect == "audio_multiband";
            audio_state.active.store(is_audio, Ordering::Relaxed);
            auto_runtime
                .ambilight_active
                .store(cfg.kbd_effect == "ambilight", Ordering::Relaxed);

            // Priority 1: Notification double-flash override
            let flash_left = auto_runtime.flash_ticks.load(Ordering::Relaxed);
            if flash_left > 0 {
                auto_runtime
                    .flash_ticks
                    .store(flash_left - 1, Ordering::Relaxed);
                last_static_sig = None;
                let on = (flash_left >= 12) || (flash_left >= 4 && flash_left < 8);
                if on {
                    let _ = hardware::write_kbd_rgb(
                        auto_cfg.notif_flash_r,
                        auto_cfg.notif_flash_g,
                        auto_cfg.notif_flash_b,
                        4,
                    );
                } else {
                    let _ = hardware::write_kbd_rgb(0, 0, 0, 0);
                }
                tokio::time::sleep(Duration::from_millis(55)).await;
                continue;
            }

            // Priority 2: Idle RGB Off override
            if auto_runtime.is_idle.load(Ordering::Relaxed) {
                if !was_idle {
                    let _ = hardware::write_kbd_rgb(0, 0, 0, 0);
                    was_idle = true;
                    last_static_sig = None;
                }
                tokio::time::sleep(Duration::from_millis(250)).await;
                continue;
            } else if was_idle {
                was_idle = false;
                last_static_sig = None;
            }

            // Priority 3: Low-Battery (<20% discharging) Red Warning Pulse
            if auto_runtime.low_battery_active.load(Ordering::Relaxed) {
                last_static_sig = None;
                phase = (phase + 0.14 * DT_SCALE) % std::f32::consts::TAU;
                let wave = 0.12 + 0.88 * (0.5 * (1.0 + phase.sin()));
                apply_smoothed(
                    &mut smooth_r,
                    &mut smooth_g,
                    &mut smooth_b,
                    255.0 * wave,
                    20.0 * wave,
                    20.0 * wave,
                    0.35,
                    cfg.kbd_brightness.max(2),
                );
                tokio::time::sleep(Duration::from_millis(FRAME_MS)).await;
                continue;
            }

            match cfg.kbd_effect.as_str() {
                "static" => {
                    let sig = (cfg.kbd_r, cfg.kbd_g, cfg.kbd_b, cfg.kbd_brightness);
                    if last_static_sig != Some(sig) {
                        hardware::reset_kbd_rgb_cache();
                        smooth_r = cfg.kbd_r as f32;
                        smooth_g = cfg.kbd_g as f32;
                        smooth_b = cfg.kbd_b as f32;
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
                    phase = (phase + 0.045 * speed_mult * DT_SCALE) % (std::f32::consts::TAU);
                    // Gentle perceptual curve so low-brightness fade stays silky smooth
                    let raw_wave = 0.5 * (1.0 + phase.sin());
                    let wave = 0.12 + 0.88 * raw_wave.powf(1.25);
                    apply_smoothed(
                        &mut smooth_r,
                        &mut smooth_g,
                        &mut smooth_b,
                        cfg.kbd_r as f32 * wave,
                        cfg.kbd_g as f32 * wave,
                        cfg.kbd_b as f32 * wave,
                        0.40,
                        cfg.kbd_brightness,
                    );
                    tokio::time::sleep(Duration::from_millis(FRAME_MS)).await;
                }
                "rainbow" => {
                    last_static_sig = None;
                    phase = (phase + 2.4 * speed_mult * DT_SCALE) % 360.0;
                    let (r, g, b) = hsv_to_rgb(phase, 0.92, 1.0);
                    apply_smoothed(
                        &mut smooth_r,
                        &mut smooth_g,
                        &mut smooth_b,
                        r as f32,
                        g as f32,
                        b as f32,
                        0.32,
                        cfg.kbd_brightness,
                    );
                    tokio::time::sleep(Duration::from_millis(FRAME_MS)).await;
                }
                "cyber_pulse" => {
                    last_static_sig = None;
                    phase = (phase + 0.05 * speed_mult * DT_SCALE) % (std::f32::consts::TAU);
                    let t = 0.5 * (1.0 + phase.sin());
                    let tr = cfg.kbd_r as f32 + (cfg.kbd_secondary_r as f32 - cfg.kbd_r as f32) * t;
                    let tg = cfg.kbd_g as f32 + (cfg.kbd_secondary_g as f32 - cfg.kbd_g as f32) * t;
                    let tb = cfg.kbd_b as f32 + (cfg.kbd_secondary_b as f32 - cfg.kbd_b as f32) * t;
                    apply_smoothed(
                        &mut smooth_r,
                        &mut smooth_g,
                        &mut smooth_b,
                        tr,
                        tg,
                        tb,
                        0.35,
                        cfg.kbd_brightness,
                    );
                    tokio::time::sleep(Duration::from_millis(FRAME_MS)).await;
                }
                "temp_reactive" => {
                    last_static_sig = None;
                    let temp = hardware::read_cpu_temp_uniwill();
                    let (r, g, b) = temp_to_rgb(temp);
                    apply_smoothed(
                        &mut smooth_r,
                        &mut smooth_g,
                        &mut smooth_b,
                        r as f32,
                        g as f32,
                        b as f32,
                        0.18,
                        cfg.kbd_brightness,
                    );
                    tokio::time::sleep(Duration::from_millis(60)).await;
                }
                "ambilight" => {
                    last_static_sig = None;
                    let (r, g, b) = *auto_runtime
                        .ambilight_rgb
                        .lock()
                        .unwrap_or_else(|e| e.into_inner());
                    apply_smoothed(
                        &mut smooth_r,
                        &mut smooth_g,
                        &mut smooth_b,
                        r as f32,
                        g as f32,
                        b as f32,
                        0.22,
                        cfg.kbd_brightness,
                    );
                    tokio::time::sleep(Duration::from_millis(FRAME_MS)).await;
                }
                "audio_reactive" | "audio_multiband" => {
                    last_static_sig = None;
                    let bands = audio_state.get_bands();
                    let sensitivity = 0.55 + (cfg.kbd_speed.clamp(1, 10) as f32) * 0.15;
                    let beat = (bands.bass * sensitivity).clamp(0.0, 1.0);
                    let punch = (bands.punch * sensitivity).clamp(0.0, 1.0);
                    let intensity = (0.08 + 0.62 * beat + 0.30 * punch).clamp(0.08, 1.0);

                    let (mut base_r, mut base_g, mut base_b) = if auto_cfg.music_bass_club_mode {
                        let (hr, hg, hb) = hsv_to_rgb(bands.beat_hue, 0.95, 1.0);
                        (hr as f32, hg as f32, hb as f32)
                    } else {
                        let mix = (beat * 0.65 + punch * 0.55).clamp(0.0, 1.0).powf(1.2);
                        (
                            lerp(cfg.kbd_r as f32, cfg.kbd_secondary_r as f32, mix) as f32,
                            lerp(cfg.kbd_g as f32, cfg.kbd_secondary_g as f32, mix) as f32,
                            lerp(cfg.kbd_b as f32, cfg.kbd_secondary_b as f32, mix) as f32,
                        )
                    };

                    if bands.drop_flash > 0.20 {
                        let d = bands.drop_flash.clamp(0.0, 1.0);
                        base_r = lerp(base_r, auto_cfg.drop_flash_r as f32, d) as f32;
                        base_g = lerp(base_g, auto_cfg.drop_flash_g as f32, d) as f32;
                        base_b = lerp(base_b, auto_cfg.drop_flash_b as f32, d) as f32;
                    }

                    apply_smoothed(
                        &mut smooth_r,
                        &mut smooth_g,
                        &mut smooth_b,
                        base_r * intensity,
                        base_g * intensity,
                        base_b * intensity,
                        0.55,
                        cfg.kbd_brightness,
                    );
                    tokio::time::sleep(Duration::from_millis(FRAME_MS)).await;
                }
                _ => {
                    tokio::time::sleep(Duration::from_millis(150)).await;
                }
            }
        }
    });
}

fn is_gui_socket_alive(sock: &std::path::Path) -> bool {
    use std::io::Write;
    use std::os::unix::net::UnixStream;

    if !sock.exists() {
        return false;
    }
    match UnixStream::connect(sock) {
        Ok(mut stream) => {
            let _ = stream.set_write_timeout(Some(Duration::from_millis(200)));
            let _ = stream.write_all(b"PING\n");
            true
        }
        Err(_) => false,
    }
}

fn gui_is_running() -> bool {
    if let Ok(entries) = std::fs::read_dir("/run/user") {
        for entry in entries.flatten() {
            let sock = entry.path().join("thunderobot-cc.sock");
            if is_gui_socket_alive(&sock) {
                return true;
            }
        }
    }
    is_gui_socket_alive(std::path::Path::new("/tmp/thunderobot-cc.sock"))
}

pub fn run_headless_daemon(config_override: Option<String>) {
    let cfg_path = config_override
        .map(std::path::PathBuf::from)
        .unwrap_or_else(hardware::config_path);

    let mut phase: f32 = 0.0;
    let mut last_static_sig: Option<(u8, u8, u8, u8)> = None;
    const DAEMON_FRAME_MS: u64 = 33;
    const DAEMON_DT_SCALE: f32 = 33.0 / 55.0;

    loop {
        // Yield LED control automatically while the GUI tray app is running
        if gui_is_running() {
            last_static_sig = None;
            hardware::reset_kbd_rgb_cache();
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
                    hardware::reset_kbd_rgb_cache();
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
            "breathing" | "audio_reactive" | "audio_multiband" | "ambilight" => {
                last_static_sig = None;
                phase = (phase + 0.045 * speed_mult * DAEMON_DT_SCALE) % (std::f32::consts::TAU);
                let wave = 0.12 + 0.88 * (0.5 * (1.0 + phase.sin())).powf(1.25);
                let r = (cfg.kbd_r as f32 * wave).round() as u8;
                let g = (cfg.kbd_g as f32 * wave).round() as u8;
                let b = (cfg.kbd_b as f32 * wave).round() as u8;
                let _ = hardware::write_kbd_rgb(r, g, b, cfg.kbd_brightness);
                std::thread::sleep(Duration::from_millis(DAEMON_FRAME_MS));
            }
            "rainbow" => {
                last_static_sig = None;
                phase = (phase + 2.4 * speed_mult * DAEMON_DT_SCALE) % 360.0;
                let (r, g, b) = hsv_to_rgb(phase, 0.92, 1.0);
                let _ = hardware::write_kbd_rgb(r, g, b, cfg.kbd_brightness);
                std::thread::sleep(Duration::from_millis(DAEMON_FRAME_MS));
            }
            "cyber_pulse" => {
                last_static_sig = None;
                phase = (phase + 0.05 * speed_mult * DAEMON_DT_SCALE) % (std::f32::consts::TAU);
                let t = 0.5 * (1.0 + phase.sin());
                let r = lerp(cfg.kbd_r as f32, cfg.kbd_secondary_r as f32, t);
                let g = lerp(cfg.kbd_g as f32, cfg.kbd_secondary_g as f32, t);
                let b = lerp(cfg.kbd_b as f32, cfg.kbd_secondary_b as f32, t);
                let _ = hardware::write_kbd_rgb(r, g, b, cfg.kbd_brightness);
                std::thread::sleep(Duration::from_millis(DAEMON_FRAME_MS));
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::net::UnixListener;

    #[test]
    fn hsv_and_lerp_produce_expected_colors() {
        assert_eq!(hsv_to_rgb(0.0, 1.0, 1.0), (255, 0, 0));
        assert_eq!(hsv_to_rgb(120.0, 1.0, 1.0), (0, 255, 0));
        assert_eq!(hsv_to_rgb(240.0, 1.0, 1.0), (0, 0, 255));
        assert_eq!(lerp(0.0, 100.0, 0.5), 50);
        assert_eq!(lerp(10.0, 20.0, 2.0), 20);
    }

    #[test]
    fn temp_to_rgb_transitions_from_cool_to_hot() {
        assert_eq!(temp_to_rgb(40.0), (66, 245, 227));
        let mid = temp_to_rgb(70.0);
        assert_eq!(mid, (245, 158, 11));
        let hot = temp_to_rgb(95.0);
        assert_eq!(hot, (239, 35, 60));
    }

    #[test]
    fn detects_live_vs_stale_gui_socket() {
        let sock_path = std::env::temp_dir().join(format!(
            "thunderdeck_test_sock_{}.sock",
            std::process::id()
        ));
        let _ = std::fs::remove_file(&sock_path);
        assert!(!is_gui_socket_alive(&sock_path));

        let listener = UnixListener::bind(&sock_path).unwrap();
        assert!(is_gui_socket_alive(&sock_path));
        drop(listener);

        // File still exists on disk as a stale socket, but no process listens
        assert!(sock_path.exists());
        assert!(!is_gui_socket_alive(&sock_path));
        let _ = std::fs::remove_file(&sock_path);
    }
}
