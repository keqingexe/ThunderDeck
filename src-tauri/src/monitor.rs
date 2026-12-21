use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::fs;
use std::process::Command;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

const MAX_HISTORY_POINTS: usize = 720; // 720 * 5s = 1 hour

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HistoryPoint {
    pub ts_secs: u64,
    pub cpu_temp: f32,
    pub gpu_temp: f32,
    pub cpu_usage: f32,
    pub gpu_usage: f32,
    pub gpu_power_w: f32,
    pub fan1_rpm: u32,
    pub fan2_rpm: u32,
    pub ram_used_mb: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionHistoryReport {
    pub points: Vec<HistoryPoint>,
    pub max_cpu_temp: f32,
    pub max_gpu_temp: f32,
    pub avg_cpu_temp: f32,
    pub avg_gpu_power_w: f32,
    pub max_fan_rpm: u32,
    pub duration_mins: u32,
}

#[derive(Default)]
pub struct SessionHistory {
    points: VecDeque<HistoryPoint>,
    last_recorded: Option<Instant>,
}

impl SessionHistory {
    pub fn maybe_record(
        &mut self,
        cpu_temp: f32,
        gpu_temp: f32,
        cpu_usage: f32,
        gpu_usage: f32,
        gpu_power_w: f32,
        fan1_rpm: u32,
        fan2_rpm: u32,
        ram_used_mb: u64,
    ) {
        if let Some(last) = self.last_recorded {
            if last.elapsed().as_secs() < 5 {
                return;
            }
        }
        self.last_recorded = Some(Instant::now());
        let ts_secs = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);

        if self.points.len() >= MAX_HISTORY_POINTS {
            self.points.pop_front();
        }
        self.points.push_back(HistoryPoint {
            ts_secs,
            cpu_temp,
            gpu_temp,
            cpu_usage,
            gpu_usage,
            gpu_power_w,
            fan1_rpm,
            fan2_rpm,
            ram_used_mb,
        });
    }

    pub fn clear(&mut self) {
        self.points.clear();
        self.last_recorded = None;
    }

    pub fn report(&self) -> SessionHistoryReport {
        let pts: Vec<HistoryPoint> = self.points.iter().cloned().collect();
        if pts.is_empty() {
            return SessionHistoryReport {
                points: vec![],
                max_cpu_temp: 0.0,
                max_gpu_temp: 0.0,
                avg_cpu_temp: 0.0,
                avg_gpu_power_w: 0.0,
                max_fan_rpm: 0,
                duration_mins: 0,
            };
        }

        let mut max_cpu = 0.0f32;
        let mut max_gpu = 0.0f32;
        let mut sum_cpu = 0.0f32;
        let mut sum_pwr = 0.0f32;
        let mut max_fan = 0u32;

        for p in &pts {
            if p.cpu_temp > max_cpu {
                max_cpu = p.cpu_temp;
            }
            if p.gpu_temp > max_gpu {
                max_gpu = p.gpu_temp;
            }
            sum_cpu += p.cpu_temp;
            sum_pwr += p.gpu_power_w;
            max_fan = max_fan.max(p.fan1_rpm).max(p.fan2_rpm);
        }

        let n = pts.len() as f32;
        let dur_secs = pts
            .last()
            .unwrap()
            .ts_secs
            .saturating_sub(pts.first().unwrap().ts_secs);

        SessionHistoryReport {
            points: pts,
            max_cpu_temp: max_cpu,
            max_gpu_temp: max_gpu,
            avg_cpu_temp: (sum_cpu / n * 10.0).round() / 10.0,
            avg_gpu_power_w: (sum_pwr / n * 10.0).round() / 10.0,
            max_fan_rpm: max_fan,
            duration_mins: (dur_secs / 60) as u32,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProcessInfo {
    pub pid: u32,
    pub name: String,
    pub cpu_pct: f32,
    pub ram_mb: f32,
    pub gpu_pct: f32,
    pub vram_mb: u32,
    pub io_kbps: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProcessSnapshot {
    pub processes: Vec<ProcessInfo>,
    pub total_processes: usize,
    pub net_rx_kbps: f32,
    pub net_tx_kbps: f32,
}

#[derive(Default)]
pub struct ProcessMonitor {
    prev_cpu_ticks: HashMap<u32, u64>,
    prev_io_bytes: HashMap<u32, u64>,
    prev_total_cpu: u64,
    prev_time: Option<Instant>,
    num_cpus: f32,
}

fn read_total_cpu_ticks() -> u64 {
    let Ok(content) = fs::read_to_string("/proc/stat") else {
        return 0;
    };
    let Some(first) = content.lines().next() else {
        return 0;
    };
    first
        .split_whitespace()
        .skip(1)
        .filter_map(|s| s.parse::<u64>().ok())
        .sum()
}

fn read_nvidia_process_usage() -> HashMap<u32, (f32, u32)> {
    let mut map: HashMap<u32, (f32, u32)> = HashMap::new();
    let Ok(out) = Command::new("nvidia-smi")
        .args(["pmon", "-c", "1", "-s", "um"])
        .output()
    else {
        return map;
    };
    if !out.status.success() {
        return map;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    for line in text.lines() {
        let l = line.trim();
        if l.is_empty() || l.starts_with('#') {
            continue;
        }
        let cols: Vec<&str> = l.split_whitespace().collect();
        // Format: gpu pid type sm mem enc dec jpg ofa fb ccpm command
        if cols.len() >= 10 {
            if let Ok(pid) = cols[1].parse::<u32>() {
                let sm = cols[3].parse::<f32>().unwrap_or(0.0);
                let fb = cols[9].parse::<u32>().unwrap_or(0);
                let entry = map.entry(pid).or_insert((0.0, 0));
                entry.0 = entry.0.max(sm);
                entry.1 = entry.1.max(fb);
            }
        }
    }
    map
}

fn parse_proc_stat(stat_raw: &str) -> Option<(String, u64)> {
    let start = stat_raw.find('(')?;
    let end = stat_raw.rfind(')')?;
    let name = stat_raw[start + 1..end].to_string();
    let rest: Vec<&str> = stat_raw[end + 2..].split_whitespace().collect();
    // utime = field 14 (index 11 after state), stime = field 15 (index 12)
    if rest.len() > 12 {
        let utime = rest[11].parse::<u64>().unwrap_or(0);
        let stime = rest[12].parse::<u64>().unwrap_or(0);
        return Some((name, utime + stime));
    }
    None
}

fn read_proc_rss_mb(pid: u32) -> f32 {
    let Ok(status) = fs::read_to_string(format!("/proc/{pid}/status")) else {
        return 0.0;
    };
    for line in status.lines() {
        if let Some(rest) = line.strip_prefix("VmRSS:") {
            let kb = rest
                .split_whitespace()
                .next()
                .and_then(|s| s.parse::<f32>().ok())
                .unwrap_or(0.0);
            return (kb / 1024.0 * 10.0).round() / 10.0;
        }
    }
    0.0
}

fn read_proc_io_bytes(pid: u32) -> u64 {
    let Ok(io) = fs::read_to_string(format!("/proc/{pid}/io")) else {
        return 0;
    };
    let mut total = 0u64;
    for line in io.lines() {
        if let Some(rest) = line.strip_prefix("read_bytes:") {
            total += rest.trim().parse::<u64>().unwrap_or(0);
        } else if let Some(rest) = line.strip_prefix("write_bytes:") {
            total += rest.trim().parse::<u64>().unwrap_or(0);
        }
    }
    total
}

impl ProcessMonitor {
    pub fn snapshot(&mut self, net_rx_kbps: f32, net_tx_kbps: f32) -> ProcessSnapshot {
        if self.num_cpus <= 0.0 {
            self.num_cpus = std::thread::available_parallelism()
                .map(|n| n.get() as f32)
                .unwrap_or(16.0);
        }

        let total_cpu = read_total_cpu_ticks();
        let d_total = total_cpu.saturating_sub(self.prev_total_cpu);
        let elapsed_secs = self
            .prev_time
            .map(|t| t.elapsed().as_secs_f32().max(0.2))
            .unwrap_or(1.0);

        let gpu_map = read_nvidia_process_usage();
        let mut next_cpu_ticks = HashMap::new();
        let mut next_io_bytes = HashMap::new();
        let mut list: Vec<ProcessInfo> = Vec::new();
        let mut total_processes = 0usize;

        if let Ok(entries) = fs::read_dir("/proc") {
            for entry in entries.flatten() {
                let fname = entry.file_name();
                let Ok(pid) = fname.to_string_lossy().parse::<u32>() else {
                    continue;
                };
                total_processes += 1;

                let Ok(stat_raw) = fs::read_to_string(format!("/proc/{pid}/stat")) else {
                    continue;
                };
                let Some((name, proc_ticks)) = parse_proc_stat(&stat_raw) else {
                    continue;
                };
                next_cpu_ticks.insert(pid, proc_ticks);

                let ram_mb = read_proc_rss_mb(pid);
                let (gpu_pct, vram_mb) = gpu_map.get(&pid).copied().unwrap_or((0.0, 0));

                // Skip kernel threads with 0 RAM & 0 GPU
                if ram_mb <= 0.1 && vram_mb == 0 && gpu_pct <= 0.0 {
                    continue;
                }

                let cpu_pct = if d_total > 0 {
                    if let Some(&prev) = self.prev_cpu_ticks.get(&pid) {
                        let dp = proc_ticks.saturating_sub(prev) as f32;
                        ((dp / d_total as f32) * 100.0 * self.num_cpus).clamp(0.0, 100.0 * self.num_cpus)
                    } else {
                        0.0
                    }
                } else {
                    0.0
                };

                let io_now = read_proc_io_bytes(pid);
                next_io_bytes.insert(pid, io_now);
                let io_kbps = if let Some(&prev_io) = self.prev_io_bytes.get(&pid) {
                    let dio = io_now.saturating_sub(prev_io) as f32;
                    ((dio / 1024.0) / elapsed_secs * 10.0).round() / 10.0
                } else {
                    0.0
                };

                list.push(ProcessInfo {
                    pid,
                    name,
                    cpu_pct: (cpu_pct * 10.0).round() / 10.0,
                    ram_mb,
                    gpu_pct,
                    vram_mb,
                    io_kbps,
                });
            }
        }

        self.prev_cpu_ticks = next_cpu_ticks;
        self.prev_io_bytes = next_io_bytes;
        self.prev_total_cpu = total_cpu;
        self.prev_time = Some(Instant::now());

        // Default sort: highest RAM + active GPU/CPU at top, keep top 60 for snappy UI
        list.sort_by(|a, b| {
            b.ram_mb
                .partial_cmp(&a.ram_mb)
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        list.truncate(60);

        ProcessSnapshot {
            processes: list,
            total_processes,
            net_rx_kbps,
            net_tx_kbps,
        }
    }
}

pub fn kill_process(pid: u32) -> Result<(), String> {
    if pid <= 1 {
        return Err("Sistem süreci sonlandırılamaz".to_string());
    }
    let status = Command::new("kill")
        .args(["-TERM", &pid.to_string()])
        .status()
        .map_err(|e| format!("kill çalıştırılamadı: {e}"))?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("PID {pid} sonlandırılamadı (yetki yok veya kapandı)"))
    }
}
