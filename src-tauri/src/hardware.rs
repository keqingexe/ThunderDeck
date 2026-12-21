use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

pub const PLATFORM_DIR: &str = "/sys/devices/platform/INOU0000:00";
pub const KBD_LED_DIR: &str = "/sys/class/leds/uniwill:multicolor:kbd_backlight";
pub const STATUS_LED_DIR: &str = "/sys/class/leds/uniwill:multicolor:status";
pub const BAT_DIR: &str = "/sys/class/power_supply/BAT0";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Telemetry {
    pub cpu_model: String,
    pub cpu_temp: f32,
    pub cpu_usage: f32,
    pub cpu_freq_mhz: u32,
    pub gpu_name: String,
    pub gpu_temp: f32,
    pub gpu_usage: f32,
    pub gpu_power_w: f32,
    pub fan1_rpm: u32,
    pub fan1_pwm_pct: u32,
    pub fan2_rpm: u32,
    pub fan2_pwm_pct: u32,
    pub battery_percent: u32,
    pub battery_status: String,
    pub battery_health_pct: u32,
    pub charge_type: String,
    pub charge_types_available: Vec<String>,
    pub driver_loaded: bool,
    pub has_write_permission: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ControlsState {
    pub fn_lock: bool,
    pub super_key_enable: bool,
    pub touchpad_toggle_enable: bool,
    pub rainbow_animation: bool,
    pub breathing_in_suspend: bool,
    pub ac_auto_boot: bool,
    pub usb_powershare_high: bool,
    pub usb_c_power_priority: String,
    pub ctgp_offset: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LightingConfig {
    pub kbd_r: u8,
    pub kbd_g: u8,
    pub kbd_b: u8,
    pub kbd_brightness: u8,
    pub kbd_effect: String,
    pub kbd_speed: u8,
    pub kbd_secondary_r: u8,
    pub kbd_secondary_g: u8,
    pub kbd_secondary_b: u8,
    pub status_r: u8,
    pub status_g: u8,
    pub status_b: u8,
    pub status_brightness: u8,
    pub status_available: bool,
}

impl Default for LightingConfig {
    fn default() -> Self {
        Self {
            kbd_r: 66,
            kbd_g: 245,
            kbd_b: 227,
            kbd_brightness: 4,
            kbd_effect: "static".to_string(),
            kbd_speed: 5,
            kbd_secondary_r: 168,
            kbd_secondary_g: 85,
            kbd_secondary_b: 247,
            status_r: 66,
            status_g: 245,
            status_b: 227,
            status_brightness: 200,
            status_available: Path::new(STATUS_LED_DIR).exists(),
        }
    }
}

#[derive(Default)]
pub struct CpuStatTracker {
    prev_total: u64,
    prev_idle: u64,
    cached_model: Option<String>,
}

impl CpuStatTracker {
    pub fn read_usage(&mut self) -> f32 {
        let Ok(content) = fs::read_to_string("/proc/stat") else {
            return 0.0;
        };
        let Some(first) = content.lines().next() else {
            return 0.0;
        };
        let vals: Vec<u64> = first
            .split_whitespace()
            .skip(1)
            .filter_map(|s| s.parse::<u64>().ok())
            .collect();
        if vals.len() < 4 {
            return 0.0;
        }
        let idle = vals[3] + vals.get(4).copied().unwrap_or(0);
        let total: u64 = vals.iter().sum();

        let d_total = total.saturating_sub(self.prev_total);
        let d_idle = idle.saturating_sub(self.prev_idle);
        self.prev_total = total;
        self.prev_idle = idle;

        if d_total == 0 {
            return 0.0;
        }
        ((d_total.saturating_sub(d_idle)) as f32 / d_total as f32 * 100.0).clamp(0.0, 100.0)
    }

    pub fn cpu_model(&mut self) -> String {
        if let Some(m) = &self.cached_model {
            return m.clone();
        }
        let model = fs::read_to_string("/proc/cpuinfo")
            .ok()
            .and_then(|c| {
                c.lines()
                    .find(|l| l.starts_with("model name"))
                    .and_then(|l| l.split(':').nth(1))
                    .map(|s| s.trim().to_string())
            })
            .unwrap_or_else(|| "Intel Core Processor".to_string());
        self.cached_model = Some(model.clone());
        model
    }
}

fn read_trim(path: impl AsRef<Path>) -> Option<String> {
    fs::read_to_string(path).ok().map(|s| s.trim().to_string())
}

fn read_u32(path: impl AsRef<Path>) -> u32 {
    read_trim(path)
        .and_then(|s| s.parse::<u32>().ok())
        .unwrap_or(0)
}

pub fn find_uniwill_hwmon() -> Option<PathBuf> {
    let entries = fs::read_dir("/sys/class/hwmon").ok()?;
    for entry in entries.flatten() {
        let p = entry.path();
        if read_trim(p.join("name")).as_deref() == Some("uniwill") {
            return Some(p);
        }
    }
    None
}

pub fn read_cpu_temp_uniwill() -> f32 {
    if let Some(hwmon) = find_uniwill_hwmon() {
        let raw = read_u32(hwmon.join("temp1_input"));
        if raw > 0 {
            return raw as f32 / 1000.0;
        }
    }
    0.0
}

pub fn read_gpu_temp_fast() -> f32 {
    if let Some(hwmon) = find_uniwill_hwmon() {
        let raw = read_u32(hwmon.join("temp2_input"));
        if raw > 0 {
            return raw as f32 / 1000.0;
        }
    }
    let out = Command::new("nvidia-smi")
        .args(["--query-gpu=temperature.gpu", "--format=csv,noheader,nounits"])
        .output();
    if let Ok(o) = out {
        if o.status.success() {
            if let Ok(t) = String::from_utf8_lossy(&o.stdout).trim().parse::<f32>() {
                return t;
            }
        }
    }
    0.0
}

fn read_cpu_freq_mhz() -> u32 {
    if let Some(s) = read_trim("/sys/devices/system/cpu/cpu0/cpufreq/scaling_cur_freq") {
        if let Ok(khz) = s.parse::<u32>() {
            return khz / 1000;
        }
    }
    0
}

fn read_nvidia_info() -> (String, f32, f32, f32) {
    let out = Command::new("nvidia-smi")
        .args([
            "--query-gpu=name,temperature.gpu,utilization.gpu,power.draw",
            "--format=csv,noheader,nounits",
        ])
        .output();

    if let Ok(o) = out {
        if o.status.success() {
            let text = String::from_utf8_lossy(&o.stdout);
            if let Some(line) = text.lines().next() {
                let parts: Vec<&str> = line.split(',').map(|s| s.trim()).collect();
                if parts.len() >= 4 {
                    let name = parts[0].to_string();
                    let temp = parts[1].parse::<f32>().unwrap_or(0.0);
                    let util = parts[2].parse::<f32>().unwrap_or(0.0);
                    let power = parts[3].parse::<f32>().unwrap_or(0.0);
                    return (name, temp, util, power);
                }
            }
        }
    }
    ("Discrete GPU".to_string(), 0.0, 0.0, 0.0)
}

fn parse_charge_types(raw: &str) -> (String, Vec<String>) {
    let mut active = String::from("Standard");
    let mut all = Vec::new();
    for tok in raw.split_whitespace() {
        if tok.starts_with('[') && tok.ends_with(']') {
            let clean = tok[1..tok.len() - 1].to_string();
            active = clean.clone();
            all.push(clean);
        } else {
            all.push(tok.to_string());
        }
    }
    (active, all)
}

pub fn check_write_permission() -> bool {
    let test_path = Path::new(KBD_LED_DIR).join("brightness");
    fs::OpenOptions::new().write(true).open(test_path).is_ok()
}

pub fn read_telemetry(cpu_tracker: &mut CpuStatTracker) -> Telemetry {
    let hwmon = find_uniwill_hwmon();
    let driver_loaded = Path::new(PLATFORM_DIR).exists() && hwmon.is_some();

    let (cpu_temp, gpu_temp_ec, fan1_rpm, fan1_pwm, fan2_rpm, fan2_pwm) =
        if let Some(h) = &hwmon {
            (
                read_u32(h.join("temp1_input")) as f32 / 1000.0,
                read_u32(h.join("temp2_input")) as f32 / 1000.0,
                read_u32(h.join("fan1_input")),
                read_u32(h.join("pwm1")),
                read_u32(h.join("fan2_input")),
                read_u32(h.join("pwm2")),
            )
        } else {
            (0.0, 0.0, 0, 0, 0, 0)
        };

    let (gpu_name, nv_temp, gpu_usage, gpu_power_w) = read_nvidia_info();
    let gpu_temp = if gpu_temp_ec > 0.0 {
        gpu_temp_ec
    } else {
        nv_temp
    };

    let bat_pct = read_u32(Path::new(BAT_DIR).join("capacity"));
    let bat_status = read_trim(Path::new(BAT_DIR).join("status")).unwrap_or_else(|| "Unknown".into());
    let charge_full = read_u32(Path::new(BAT_DIR).join("charge_full"));
    let charge_design = read_u32(Path::new(BAT_DIR).join("charge_full_design"));
    let health = if charge_design > 0 {
        ((charge_full as f64 / charge_design as f64) * 100.0).round() as u32
    } else {
        100
    };

    let (charge_type, charge_types_available) =
        match read_trim(Path::new(BAT_DIR).join("charge_types")) {
            Some(raw) => parse_charge_types(&raw),
            None => ("Standard".into(), vec!["Standard".into()]),
        };

    Telemetry {
        cpu_model: cpu_tracker.cpu_model(),
        cpu_temp,
        cpu_usage: cpu_tracker.read_usage(),
        cpu_freq_mhz: read_cpu_freq_mhz(),
        gpu_name,
        gpu_temp,
        gpu_usage,
        gpu_power_w,
        fan1_rpm,
        fan1_pwm_pct: (fan1_pwm * 100) / 255,
        fan2_rpm,
        fan2_pwm_pct: (fan2_pwm * 100) / 255,
        battery_percent: bat_pct,
        battery_status: bat_status,
        battery_health_pct: health.min(100),
        charge_type,
        charge_types_available,
        driver_loaded,
        has_write_permission: check_write_permission(),
    }
}

pub fn read_controls() -> ControlsState {
    let p = Path::new(PLATFORM_DIR);
    let read_bool = |name: &str| read_trim(p.join(name)).as_deref() == Some("1");
    ControlsState {
        fn_lock: read_bool("fn_lock"),
        super_key_enable: read_bool("super_key_enable"),
        touchpad_toggle_enable: read_bool("touchpad_toggle_enable"),
        rainbow_animation: read_bool("rainbow_animation"),
        breathing_in_suspend: read_bool("breathing_in_suspend"),
        ac_auto_boot: read_bool("ac_auto_boot"),
        usb_powershare_high: read_bool("usb_powershare_high"),
        usb_c_power_priority: read_trim(p.join("usb_c_power_priority"))
            .unwrap_or_else(|| "charging".into()),
        ctgp_offset: read_trim(p.join("ctgp_offset"))
            .and_then(|s| s.parse::<i32>().ok())
            .unwrap_or(0),
    }
}

pub fn write_kbd_rgb(r255: u8, g255: u8, b255: u8, brightness: u8) -> Result<(), String> {
    let r = ((r255 as f32 / 255.0) * 50.0).round() as u8;
    let g = ((g255 as f32 / 255.0) * 50.0).round() as u8;
    let b = ((b255 as f32 / 255.0) * 50.0).round() as u8;
    let bri = brightness.min(4);

    let p = Path::new(KBD_LED_DIR);
    fs::write(p.join("multi_intensity"), format!("{r} {g} {b}"))
        .map_err(|e| format!("Klavye RGB yazılamadı (udev izni gerekli): {e}"))?;
    fs::write(p.join("brightness"), format!("{bri}"))
        .map_err(|e| format!("Klavye parlaklığı yazılamadı: {e}"))?;
    Ok(())
}

pub fn write_status_rgb(r255: u8, g255: u8, b255: u8, brightness: u8) -> Result<(), String> {
    let p = Path::new(STATUS_LED_DIR);
    if !p.exists() {
        return Ok(());
    }
    let r = ((r255 as f32 / 255.0) * 200.0).round() as u8;
    let g = ((g255 as f32 / 255.0) * 200.0).round() as u8;
    let b = ((b255 as f32 / 255.0) * 200.0).round() as u8;
    let bri = brightness.min(200);

    fs::write(p.join("multi_intensity"), format!("{r} {g} {b}"))
        .map_err(|e| format!("Lightbar RGB yazılamadı: {e}"))?;
    fs::write(p.join("brightness"), format!("{bri}"))
        .map_err(|e| format!("Lightbar parlaklığı yazılamadı: {e}"))?;
    Ok(())
}

pub fn write_control(key: &str, value: &str) -> Result<(), String> {
    let allowed = [
        "fn_lock",
        "super_key_enable",
        "touchpad_toggle_enable",
        "rainbow_animation",
        "breathing_in_suspend",
        "ac_auto_boot",
        "usb_powershare_high",
        "usb_c_power_priority",
        "ctgp_offset",
    ];
    if !allowed.contains(&key) {
        return Err(format!("Desteklenmeyen kontrol anahtarı: {key}"));
    }
    let path = Path::new(PLATFORM_DIR).join(key);
    fs::write(&path, value).map_err(|e| format!("{key} yazılamadı (udev izni gerekli): {e}"))
}

pub fn write_charge_type(mode: &str) -> Result<(), String> {
    let allowed = ["Trickle", "Standard", "Long_Life"];
    if !allowed.contains(&mode) {
        return Err(format!("Geçersiz şarj modu: {mode}"));
    }
    let path = Path::new(BAT_DIR).join("charge_types");
    fs::write(&path, mode).map_err(|e| format!("Pil şarj modu yazılamadı (udev izni gerekli): {e}"))
}

pub fn config_path() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("thunderobot-cc").join("config.json")
}

pub fn load_lighting_config() -> LightingConfig {
    let path = config_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(mut cfg) = serde_json::from_str::<LightingConfig>(&raw) {
            cfg.status_available = Path::new(STATUS_LED_DIR).exists();
            return cfg;
        }
    }
    LightingConfig::default()
}

pub fn save_lighting_config(cfg: &LightingConfig) {
    let path = config_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(cfg) {
        let _ = fs::write(path, json);
    }
}
