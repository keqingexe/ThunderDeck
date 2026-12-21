use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HudConfig {
    pub position: String, // "top_left" | "top_right" | "bottom_left" | "bottom_right"
    pub scale: f32,       // 0.8 ..= 1.5
    pub opacity: f32,     // 0.45 ..= 0.95
    pub margin_x: i32,
    pub margin_y: i32,
    pub show_fps: bool,
    pub show_cpu: bool,
    pub show_gpu: bool,
    pub show_ram: bool,
    pub show_vram: bool,
    pub show_footer: bool,
}

impl Default for HudConfig {
    fn default() -> Self {
        Self {
            position: "top_left".to_string(),
            scale: 1.0,
            opacity: 0.78,
            margin_x: 14,
            margin_y: 14,
            show_fps: true,
            show_cpu: true,
            show_gpu: true,
            show_ram: true,
            show_vram: true,
            show_footer: true,
        }
    }
}

impl HudConfig {
    /// Computes crisp pixel dimensions based on enabled rows and user scale
    pub fn window_size(&self) -> (i32, i32) {
        let mut h: f32 = 22.0; // padding + borders
        if self.show_fps {
            h += 24.0;
        }
        let bar_rows = [self.show_cpu, self.show_gpu, self.show_ram, self.show_vram]
            .iter()
            .filter(|&&v| v)
            .count();
        h += bar_rows as f32 * 26.0;
        if self.show_footer {
            h += 20.0;
        }
        h = h.max(46.0);
        let s = self.scale.clamp(0.8, 1.5);
        ((254.0 * s).round() as i32, (h * s).round() as i32)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FpsInfo {
    pub fps: Option<f32>,
    pub frametime_ms: Option<f32>,
    pub source: String,
    pub mangohud_installed: bool,
}

fn config_path() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("thunderobot-cc").join("hud.json")
}

pub fn load_config() -> HudConfig {
    let path = config_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(cfg) = serde_json::from_str::<HudConfig>(&raw) {
            return cfg;
        }
    }
    HudConfig::default()
}

pub fn save_config(cfg: &HudConfig) {
    let path = config_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(cfg) {
        let _ = fs::write(path, json);
    }
}

fn is_mangohud_installed() -> bool {
    Path::new("/usr/bin/mangohud").exists()
        || Path::new("/usr/lib/mangohud/libMangoHud.so").exists()
}

fn newest_mangohud_csv() -> Option<PathBuf> {
    let mut dirs_to_check: Vec<PathBuf> = vec![PathBuf::from("/tmp")];
    if let Some(data_dir) = dirs::data_local_dir() {
        dirs_to_check.push(data_dir.join("mangohud"));
    }
    if let Some(home) = dirs::home_dir() {
        dirs_to_check.push(home.join("mangohud"));
    }

    let now = SystemTime::now();
    let mut best: Option<(SystemTime, PathBuf)> = None;

    for dir in dirs_to_check {
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            let is_csv = name.ends_with(".csv")
                && (dir != Path::new("/tmp") || name.to_lowercase().contains("mangohud"));
            if !is_csv {
                continue;
            }
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            let Ok(modified) = meta.modified() else {
                continue;
            };
            // Only treat logs updated within the last 5 seconds as live
            if now.duration_since(modified).unwrap_or(Duration::MAX) > Duration::from_secs(5) {
                continue;
            }
            match &best {
                Some((best_t, _)) if modified <= *best_t => {}
                _ => best = Some((modified, path)),
            }
        }
    }
    best.map(|(_, p)| p)
}

fn parse_mangohud_csv_tail(path: &Path) -> Option<(f32, f32)> {
    let content = fs::read_to_string(path).ok()?;
    let mut fps_idx: Option<usize> = None;
    let mut ft_idx: Option<usize> = None;

    for line in content.lines() {
        let lower = line.to_lowercase();
        if lower.contains("fps") && lower.contains("frametime") {
            for (i, col) in lower.split(',').enumerate() {
                let c = col.trim();
                if c == "fps" {
                    fps_idx = Some(i);
                } else if c == "frametime" {
                    ft_idx = Some(i);
                }
            }
            break;
        }
    }

    let last_data = content
        .lines()
        .rev()
        .find(|l| !l.trim().is_empty() && l.trim().chars().next().is_some_and(|c| c.is_ascii_digit()))?;

    let cols: Vec<&str> = last_data.split(',').collect();
    let fi = fps_idx.unwrap_or(0);
    let ti = ft_idx.unwrap_or(1);
    let fps = cols.get(fi)?.trim().parse::<f32>().ok()?;
    let ft = cols
        .get(ti)
        .and_then(|s| s.trim().parse::<f32>().ok())
        .unwrap_or_else(|| if fps > 0.0 { 1000.0 / fps } else { 0.0 });
    Some(((fps * 10.0).round() / 10.0, (ft * 10.0).round() / 10.0))
}

/// Reads live FPS & frametime from MangoHud CSV logging if active.
pub fn read_live_fps() -> FpsInfo {
    let installed = is_mangohud_installed();
    if let Some(csv) = newest_mangohud_csv() {
        if let Some((fps, ft)) = parse_mangohud_csv_tail(&csv) {
            return FpsInfo {
                fps: Some(fps),
                frametime_ms: Some(ft),
                source: "MangoHud".to_string(),
                mangohud_installed: installed,
            };
        }
    }
    FpsInfo {
        fps: None,
        frametime_ms: None,
        source: if installed { "waiting" } else { "no_mangohud" }.to_string(),
        mangohud_installed: installed,
    }
}
