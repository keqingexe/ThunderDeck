use crate::hardware;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::sync::RwLock;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThermalAlertConfig {
    pub enabled: bool,
    pub cpu_threshold: f32,
    pub gpu_threshold: f32,
    pub cooldown_secs: u64,
}

impl Default for ThermalAlertConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            cpu_threshold: 90.0,
            gpu_threshold: 88.0,
            cooldown_secs: 60,
        }
    }
}

fn config_path() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("thunderobot-cc").join("thermal_alerts.json")
}

pub fn load_config() -> ThermalAlertConfig {
    let path = config_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(cfg) = serde_json::from_str::<ThermalAlertConfig>(&raw) {
            return cfg;
        }
    }
    ThermalAlertConfig::default()
}

pub fn save_config(cfg: &ThermalAlertConfig) {
    let path = config_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(cfg) {
        let _ = fs::write(path, json);
    }
}

pub fn send_desktop_notification(title: &str, body: &str, critical: bool) -> Result<(), String> {
    let urgency = if critical { "critical" } else { "normal" };
    let status = Command::new("notify-send")
        .args([
            "-u",
            urgency,
            "-a",
            "Thunderobot Control Center",
            "-i",
            "dialog-warning",
            title,
            body,
        ])
        .status()
        .map_err(|e| format!("notify-send çalıştırılamadı: {e}"))?;

    if status.success() {
        Ok(())
    } else {
        Err("Masaüstü bildirimi gönderilemedi (bildirim servisi çalışıyor mu?)".to_string())
    }
}

pub fn spawn_thermal_monitor(config_state: Arc<RwLock<ThermalAlertConfig>>) {
    tokio::spawn(async move {
        let mut last_cpu_alert: Option<Instant> = None;
        let mut last_gpu_alert: Option<Instant> = None;

        loop {
            tokio::time::sleep(Duration::from_secs(3)).await;

            let cfg = config_state.read().await.clone();
            if !cfg.enabled {
                continue;
            }

            let cooldown = Duration::from_secs(cfg.cooldown_secs.max(15));
            let cpu_temp = hardware::read_cpu_temp_uniwill();
            let gpu_temp = hardware::read_gpu_temp_fast();

            if cpu_temp >= cfg.cpu_threshold {
                let can_alert = last_cpu_alert
                    .map(|t| t.elapsed() >= cooldown)
                    .unwrap_or(true);
                if can_alert {
                    let _ = send_desktop_notification(
                        &format!("🔥 Termal Uyarı: CPU {:.0}°C!", cpu_temp),
                        &format!(
                            "İşlemci sıcaklığı {:.0}°C eşiğini geçti. Güç profilini veya hava akışını kontrol et.",
                            cfg.cpu_threshold
                        ),
                        true,
                    );
                    last_cpu_alert = Some(Instant::now());
                }
            }

            if gpu_temp >= cfg.gpu_threshold {
                let can_alert = last_gpu_alert
                    .map(|t| t.elapsed() >= cooldown)
                    .unwrap_or(true);
                if can_alert {
                    let _ = send_desktop_notification(
                        &format!("🔥 Termal Uyarı: GPU {:.0}°C!", gpu_temp),
                        &format!(
                            "Ekran kartı sıcaklığı {:.0}°C eşiğini geçti. cTGP veya soğutmayı kontrol et.",
                            cfg.gpu_threshold
                        ),
                        true,
                    );
                    last_gpu_alert = Some(Instant::now());
                }
            }
        }
    });
}
