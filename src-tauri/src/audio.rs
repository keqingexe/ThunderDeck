use std::io::Read;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Arc;
use std::time::Duration;

/// Shared PipeWire bass energy level (0..=1000) and active flag
pub struct AudioReactiveState {
    /// Fixed-point normalized bass level: 0 = silent, 1000 = peak beat
    pub level: AtomicU32,
    pub active: AtomicBool,
}

impl Default for AudioReactiveState {
    fn default() -> Self {
        Self {
            level: AtomicU32::new(0),
            active: AtomicBool::new(false),
        }
    }
}

impl AudioReactiveState {
    pub fn get_level(&self) -> f32 {
        (self.level.load(Ordering::Relaxed) as f32 / 1000.0).clamp(0.0, 1.0)
    }
}

fn spawn_capture_process() -> Option<Child> {
    // PipeWire PulseAudio compatibility layer captures default speaker/headphone monitor cleanly
    if let Ok(child) = Command::new("parec")
        .args([
            "--format=s16le",
            "--rate=16000",
            "--channels=1",
            "--latency-msec=30",
            "--device=@DEFAULT_MONITOR@",
        ])
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
    {
        return Some(child);
    }

    // Fallback to pw-record raw stream if parec is unavailable
    Command::new("pw-record")
        .args([
            "--raw",
            "--format=s16",
            "--rate=16000",
            "--channels=1",
            "-",
        ])
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()
}

/// Runs a lightweight background thread that only spawns `parec` while `active == true`.
/// When disabled, zero audio capture process runs and CPU usage is 0%.
pub fn spawn_audio_monitor(state: Arc<AudioReactiveState>) {
    std::thread::spawn(move || {
        // 512 mono s16le samples @ 16kHz = 32ms frame (~31 FPS)
        const SAMPLES: usize = 512;
        let mut buf = [0u8; SAMPLES * 2];

        // 1st-order low-pass filter at ~160 Hz to isolate bass kicks & sub-bass
        // alpha = dt / (rc + dt), dt = 1/16000, rc = 1/(2*pi*160) => ~0.059
        const LP_ALPHA: f32 = 0.062;

        loop {
            if !state.active.load(Ordering::Relaxed) {
                state.level.store(0, Ordering::Relaxed);
                std::thread::sleep(Duration::from_millis(120));
                continue;
            }

            let Some(mut child) = spawn_capture_process() else {
                state.level.store(0, Ordering::Relaxed);
                std::thread::sleep(Duration::from_millis(1000));
                continue;
            };

            let Some(mut stdout) = child.stdout.take() else {
                let _ = child.kill();
                let _ = child.wait();
                std::thread::sleep(Duration::from_millis(500));
                continue;
            };

            let mut lp_state: f32 = 0.0;
            let mut adaptive_peak: f32 = 0.08;
            let mut smoothed: f32 = 0.0;

            while state.active.load(Ordering::Relaxed) {
                if stdout.read_exact(&mut buf).is_err() {
                    break;
                }

                let mut bass_sum_sq: f32 = 0.0;
                let mut total_sum_sq: f32 = 0.0;

                for chunk in buf.chunks_exact(2) {
                    let s = i16::from_le_bytes([chunk[0], chunk[1]]) as f32 / 32768.0;
                    lp_state += LP_ALPHA * (s - lp_state);
                    bass_sum_sq += lp_state * lp_state;
                    total_sum_sq += s * s;
                }

                let bass_rms = (bass_sum_sq / SAMPLES as f32).sqrt();
                let total_rms = (total_sum_sq / SAMPLES as f32).sqrt();

                // Weight bass heavily (80%) + a touch of overall energy (20%) for vocals/melody
                let energy = bass_rms * 0.8 + total_rms * 0.2;

                if energy < 0.0025 {
                    // Silence gate
                    smoothed *= 0.72;
                } else {
                    if energy > adaptive_peak {
                        adaptive_peak = adaptive_peak * 0.4 + energy * 0.6;
                    } else {
                        adaptive_peak = (adaptive_peak * 0.985).max(0.045);
                    }
                    let norm = (energy / adaptive_peak).clamp(0.0, 1.0);
                    // Punchy attack, smooth decay
                    if norm > smoothed {
                        smoothed = smoothed * 0.25 + norm * 0.75;
                    } else {
                        smoothed = smoothed * 0.74 + norm * 0.26;
                    }
                }

                let fixed = (smoothed * 1000.0).round().clamp(0.0, 1000.0) as u32;
                state.level.store(fixed, Ordering::Relaxed);
            }

            let _ = child.kill();
            let _ = child.wait();
            state.level.store(0, Ordering::Relaxed);
        }
    });
}
