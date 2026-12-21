use crate::hardware;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

const RAPL_PKG_DIR: &str = "/sys/class/powercap/intel-rapl:0";
const INTEL_PSTATE_DIR: &str = "/sys/devices/system/cpu/intel_pstate";
const CPU_BASE_DIR: &str = "/sys/devices/system/cpu";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PowerProfile {
    pub id: String,
    pub name: String,
    pub description: String,
    pub builtin: bool,
    pub pl1_watts: u32,
    pub pl2_watts: u32,
    pub governor: String,
    pub epp: String,
    pub turbo_boost: bool,
    pub max_perf_pct: u32,
    pub ctgp_offset: i32,
    pub charge_type: Option<String>,
    pub rgb_effect: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PowerProfilesStore {
    pub active_profile_id: Option<String>,
    pub profiles: Vec<PowerProfile>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PowerLiveStatus {
    pub pl1_watts: u32,
    pub pl2_watts: u32,
    pub governor: String,
    pub epp: String,
    pub turbo_boost: bool,
    pub max_perf_pct: u32,
    pub available_governors: Vec<String>,
    pub available_epps: Vec<String>,
    pub has_power_permission: bool,
}

fn default_profiles() -> Vec<PowerProfile> {
    vec![
        PowerProfile {
            id: "silent".to_string(),
            name: "Sessiz & Pil".to_string(),
            description: "Düşük TDP, sessiz fanlar ve maksimum pil ömrü".to_string(),
            builtin: true,
            pl1_watts: 25,
            pl2_watts: 35,
            governor: "powersave".to_string(),
            epp: "power".to_string(),
            turbo_boost: false,
            max_perf_pct: 70,
            ctgp_offset: 0,
            charge_type: None,
            rgb_effect: None,
        },
        PowerProfile {
            id: "balanced".to_string(),
            name: "Dengeli".to_string(),
            description: "Günlük kullanım ve kodlama için serin, akıcı performans".to_string(),
            builtin: true,
            pl1_watts: 55,
            pl2_watts: 90,
            governor: "powersave".to_string(),
            epp: "balance_performance".to_string(),
            turbo_boost: true,
            max_perf_pct: 100,
            ctgp_offset: 5,
            charge_type: None,
            rgb_effect: None,
        },
        PowerProfile {
            id: "turbo".to_string(),
            name: "Oyun & Turbo".to_string(),
            description: "Yüksek CPU TDP + tam GPU cTGP boost ile maksimum FPS".to_string(),
            builtin: true,
            pl1_watts: 100,
            pl2_watts: 145,
            governor: "performance".to_string(),
            epp: "performance".to_string(),
            turbo_boost: true,
            max_perf_pct: 100,
            ctgp_offset: 25,
            charge_type: None,
            rgb_effect: None,
        },
    ]
}

fn profiles_path() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("thunderobot-cc").join("power_profiles.json")
}

pub fn load_store() -> PowerProfilesStore {
    let path = profiles_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(store) = serde_json::from_str::<PowerProfilesStore>(&raw) {
            if !store.profiles.is_empty() {
                return store;
            }
        }
    }
    PowerProfilesStore {
        active_profile_id: Some("balanced".to_string()),
        profiles: default_profiles(),
    }
}

pub fn save_store(store: &PowerProfilesStore) {
    let path = profiles_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(store) {
        let _ = fs::write(path, json);
    }
}

fn read_trim(path: impl AsRef<Path>) -> Option<String> {
    fs::read_to_string(path).ok().map(|s| s.trim().to_string())
}

pub fn check_power_permission() -> bool {
    let paths = [
        format!("{RAPL_PKG_DIR}/constraint_0_power_limit_uw"),
        format!("{CPU_BASE_DIR}/cpu0/cpufreq/scaling_governor"),
        format!("{INTEL_PSTATE_DIR}/no_turbo"),
    ];
    paths.iter().all(|p| {
        if !Path::new(p).exists() {
            return true;
        }
        fs::OpenOptions::new().write(true).open(p).is_ok()
    })
}

pub fn read_live_status() -> PowerLiveStatus {
    let pl1_uw = read_trim(format!("{RAPL_PKG_DIR}/constraint_0_power_limit_uw"))
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(55_000_000);
    let pl2_uw = read_trim(format!("{RAPL_PKG_DIR}/constraint_1_power_limit_uw"))
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(90_000_000);

    let governor = read_trim(format!("{CPU_BASE_DIR}/cpu0/cpufreq/scaling_governor"))
        .unwrap_or_else(|| "powersave".to_string());
    let epp = read_trim(format!(
        "{CPU_BASE_DIR}/cpu0/cpufreq/energy_performance_preference"
    ))
    .unwrap_or_else(|| "balance_performance".to_string());

    let available_governors = read_trim(format!(
        "{CPU_BASE_DIR}/cpu0/cpufreq/scaling_available_governors"
    ))
    .map(|s| s.split_whitespace().map(|x| x.to_string()).collect())
    .unwrap_or_else(|| vec!["powersave".into(), "performance".into()]);

    let available_epps = read_trim(format!(
        "{CPU_BASE_DIR}/cpu0/cpufreq/energy_performance_available_preferences"
    ))
    .map(|s| s.split_whitespace().map(|x| x.to_string()).collect())
    .unwrap_or_else(|| {
        vec![
            "power".into(),
            "balance_power".into(),
            "balance_performance".into(),
            "performance".into(),
        ]
    });

    let no_turbo = read_trim(format!("{INTEL_PSTATE_DIR}/no_turbo"))
        .and_then(|s| s.parse::<u8>().ok())
        .unwrap_or(0);
    let max_perf_pct = read_trim(format!("{INTEL_PSTATE_DIR}/max_perf_pct"))
        .and_then(|s| s.parse::<u32>().ok())
        .unwrap_or(100);

    PowerLiveStatus {
        pl1_watts: (pl1_uw / 1_000_000).clamp(10, 250) as u32,
        pl2_watts: (pl2_uw / 1_000_000).clamp(10, 250) as u32,
        governor,
        epp,
        turbo_boost: no_turbo == 0,
        max_perf_pct,
        available_governors,
        available_epps,
        has_power_permission: check_power_permission(),
    }
}

pub fn apply_profile(profile: &PowerProfile) -> Result<(), String> {
    let mut errors: Vec<String> = Vec::new();

    // 1. Intel RAPL PL1 & PL2
    let pl1_clamped = profile.pl1_watts.clamp(15, 160);
    let pl2_clamped = profile.pl2_watts.clamp(pl1_clamped, 200);
    let pl1_path = Path::new(RAPL_PKG_DIR).join("constraint_0_power_limit_uw");
    if pl1_path.exists() {
        if let Err(e) = fs::write(&pl1_path, format!("{}", pl1_clamped as u64 * 1_000_000)) {
            errors.push(format!("PL1 yazılamadı: {e}"));
        }
    }
    let pl2_path = Path::new(RAPL_PKG_DIR).join("constraint_1_power_limit_uw");
    if pl2_path.exists() {
        if let Err(e) = fs::write(&pl2_path, format!("{}", pl2_clamped as u64 * 1_000_000)) {
            errors.push(format!("PL2 yazılamadı: {e}"));
        }
    }

    // 2. CPU Governor & Energy Performance Preference across all CPUs
    if let Ok(entries) = fs::read_dir(CPU_BASE_DIR) {
        let mut gov_failed = false;
        let mut epp_failed = false;
        for entry in entries.flatten() {
            let name = entry.file_name();
            let name_str = name.to_string_lossy();
            if !name_str.starts_with("cpu")
                || !name_str[3..].chars().all(|c| c.is_ascii_digit())
                || name_str.len() <= 3
            {
                continue;
            }
            let cpufreq = entry.path().join("cpufreq");
            let gov_path = cpufreq.join("scaling_governor");
            if gov_path.exists() && fs::write(&gov_path, &profile.governor).is_err() && !gov_failed {
                gov_failed = true;
                errors.push("CPU Governor yazılamadı (izin gerekli)".to_string());
            }
            // EPP can only be set to non-performance when governor != performance on intel_pstate
            let epp_path = cpufreq.join("energy_performance_preference");
            if epp_path.exists() {
                let target_epp = if profile.governor == "performance" {
                    "performance"
                } else {
                    profile.epp.as_str()
                };
                if fs::write(&epp_path, target_epp).is_err() && !epp_failed {
                    epp_failed = true;
                    errors.push("CPU EPP yazılamadı (izin gerekli)".to_string());
                }
            }
        }
    }

    // 3. Intel P-State Turbo Boost & Max Perf %
    let no_turbo_path = Path::new(INTEL_PSTATE_DIR).join("no_turbo");
    if no_turbo_path.exists() {
        let val = if profile.turbo_boost { "0" } else { "1" };
        if let Err(e) = fs::write(&no_turbo_path, val) {
            errors.push(format!("Turbo Boost yazılamadı: {e}"));
        }
    }
    let max_perf_path = Path::new(INTEL_PSTATE_DIR).join("max_perf_pct");
    if max_perf_path.exists() {
        let pct = profile.max_perf_pct.clamp(30, 100);
        if let Err(e) = fs::write(&max_perf_path, format!("{pct}")) {
            errors.push(format!("Max Perf % yazılamadı: {e}"));
        }
    }

    // 4. NVIDIA GPU cTGP offset via Uniwill EC
    let ctgp = profile.ctgp_offset.clamp(0, 25);
    if let Err(e) = hardware::write_control("ctgp_offset", &ctgp.to_string()) {
        errors.push(e);
    }

    // 5. Optional Battery Charge Type
    if let Some(ct) = &profile.charge_type {
        if !ct.is_empty() && ct != "keep" {
            if let Err(e) = hardware::write_charge_type(ct) {
                errors.push(e);
            }
        }
    }

    if !errors.is_empty() {
        return Err(format!(
            "Güç profili kısmen/hiç uygulanamadı (sudo ./install-udev.sh çalıştır): {}",
            errors.join(" | ")
        ));
    }
    Ok(())
}
