use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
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
    const HEADER_READ_BYTES: usize = 4096;
    const TAIL_READ_BYTES: u64 = 8192;

    let mut file = File::open(path).ok()?;
    let file_len = file.metadata().ok()?.len();
    if file_len == 0 {
        return None;
    }

    // Read only the first 4KB to locate column header indices
    let header_len = (file_len as usize).min(HEADER_READ_BYTES);
    let mut header_buf = vec![0u8; header_len];
    file.read_exact(&mut header_buf).ok()?;
    let header_text = String::from_utf8_lossy(&header_buf);

    let mut fps_idx: Option<usize> = None;
    let mut ft_idx: Option<usize> = None;
    for line in header_text.lines() {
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

    // Seek near the end for large logs so polling stays O(1) even in multi-hour sessions
    let tail_text = if file_len <= HEADER_READ_BYTES as u64 {
        header_text.into_owned()
    } else {
        let seek_offset = file_len.saturating_sub(TAIL_READ_BYTES);
        file.seek(SeekFrom::Start(seek_offset)).ok()?;
        let mut tail_buf = Vec::with_capacity((file_len - seek_offset) as usize);
        file.read_to_end(&mut tail_buf).ok()?;
        let raw = String::from_utf8_lossy(&tail_buf);
        // Drop the potentially truncated first line when we sought into the middle of the file
        if seek_offset > 0 {
            if let Some(nl) = raw.find('\n') {
                raw[nl + 1..].to_string()
            } else {
                raw.into_owned()
            }
        } else {
            raw.into_owned()
        }
    };

    let last_data = tail_text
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn temp_csv(name: &str, content: &str) -> PathBuf {
        let path = std::env::temp_dir().join(format!(
            "thunderdeck_test_{}_{}.csv",
            std::process::id(),
            name
        ));
        let mut f = File::create(&path).unwrap();
        f.write_all(content.as_bytes()).unwrap();
        path
    }

    #[test]
    fn parses_small_mangohud_csv_with_custom_columns() {
        let p = temp_csv(
            "small",
            "os,cpu,gpu\nLinux,i7,RTX\ncpu_load,fps,gpu_load,frametime\n12,143.64,78,6.96\n15,164.82,81,6.07\n",
        );
        let res = parse_mangohud_csv_tail(&p);
        let _ = fs::remove_file(&p);
        assert_eq!(res, Some((164.8, 6.1)));
    }

    #[test]
    fn parses_large_mangohud_csv_via_tail_seek() {
        let mut content = String::from("fps,frametime,cpu_load\n");
        for i in 0..1000 {
            content.push_str(&format!("{:.2},{:.2},45\n", 60.0 + (i % 10) as f32, 16.6));
        }
        content.push_str("239.94,4.17,52\n");
        assert!(content.len() > 12_000);

        let p = temp_csv("large", &content);
        let res = parse_mangohud_csv_tail(&p);
        let _ = fs::remove_file(&p);
        assert_eq!(res, Some((239.9, 4.2)));
    }

    #[test]
    fn returns_none_for_empty_csv() {
        let p = temp_csv("empty", "");
        let res = parse_mangohud_csv_tail(&p);
        let _ = fs::remove_file(&p);
        assert_eq!(res, None);
    }

    #[test]
    fn hud_window_size_scales_and_clamps() {
        let cfg = HudConfig::default();
        let (w1, h1) = cfg.window_size();
        let mut bigger = cfg.clone();
        bigger.scale = 1.5;
        let (w2, h2) = bigger.window_size();
        assert!(w2 > w1 && h2 > h1);
    }
}
