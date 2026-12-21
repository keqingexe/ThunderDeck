use serde::{Deserialize, Serialize};
use std::io::Read;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Arc;
use std::time::Duration;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, Default)]
pub struct AudioBands {
    pub bass: f32,
    pub punch: f32,
    pub drop_flash: f32,
    pub beat_hue: f32,
}

/// Shared PipeWire Sub-Bass + Kick Punch + Beat-Drop detector
pub struct AudioReactiveState {
    /// Smooth sub-bass + bass level (0..=1000)
    pub bass: AtomicU32,
    /// Fast transient kick punch (0..=1000)
    pub punch: AtomicU32,
    /// Beat-drop spike flash (0..=1000)
    pub drop_flash: AtomicU32,
    /// Rotating hue (0..=3600 -> 0..360.0 deg) stepped on every strong kick
    pub beat_hue: AtomicU32,
    pub active: AtomicBool,
}

impl Default for AudioReactiveState {
    fn default() -> Self {
        Self {
            bass: AtomicU32::new(0),
            punch: AtomicU32::new(0),
            drop_flash: AtomicU32::new(0),
            beat_hue: AtomicU32::new(1750),
            active: AtomicBool::new(false),
        }
    }
}

impl AudioReactiveState {
    pub fn get_level(&self) -> f32 {
        (self.bass.load(Ordering::Relaxed) as f32 / 1000.0).clamp(0.0, 1.0)
    }

    pub fn get_bands(&self) -> AudioBands {
        AudioBands {
            bass: (self.bass.load(Ordering::Relaxed) as f32 / 1000.0).clamp(0.0, 1.0),
            punch: (self.punch.load(Ordering::Relaxed) as f32 / 1000.0).clamp(0.0, 1.0),
            drop_flash: (self.drop_flash.load(Ordering::Relaxed) as f32 / 1000.0).clamp(0.0, 1.0),
            beat_hue: (self.beat_hue.load(Ordering::Relaxed) as f32 / 10.0) % 360.0,
        }
    }
}

fn spawn_capture_process() -> Option<Child> {
    if let Ok(child) = Command::new("parec")
        .args([
            "--format=s16le",
            "--rate=16000",
            "--channels=1",
            "--latency-msec=24",
            "--device=@DEFAULT_MONITOR@",
        ])
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
    {
        return Some(child);
    }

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

/// High-responsiveness PipeWire Sub-Bass + Kick Punch + Beat-Drop analyzer.
/// Zero CPU when `active == false`.
pub fn spawn_audio_monitor(state: Arc<AudioReactiveState>) {
    std::thread::spawn(move || {
        // 400 samples @ 16kHz = 25ms frame (~40 FPS!)
        const SAMPLES: usize = 400;
        let mut buf = [0u8; SAMPLES * 2];

        // Dual low-pass crossover:
        // Sub-bass (<105 Hz): alpha ~0.040
        // Kick punch (<230 Hz): alpha ~0.085
        const LP_SUB_ALPHA: f32 = 0.040;
        const LP_KICK_ALPHA: f32 = 0.085;

        loop {
            if !state.active.load(Ordering::Relaxed) {
                state.bass.store(0, Ordering::Relaxed);
                state.punch.store(0, Ordering::Relaxed);
                state.drop_flash.store(0, Ordering::Relaxed);
                std::thread::sleep(Duration::from_millis(120));
                continue;
            }

            let Some(mut child) = spawn_capture_process() else {
                std::thread::sleep(Duration::from_millis(1000));
                continue;
            };

            let Some(mut stdout) = child.stdout.take() else {
                let _ = child.kill();
                let _ = child.wait();
                std::thread::sleep(Duration::from_millis(500));
                continue;
            };

            let mut lp_sub: f32 = 0.0;
            let mut lp_kick: f32 = 0.0;

            let mut adaptive_peak: f32 = 0.055;
            let mut rolling_avg: f32 = 0.03;
            let mut prev_energy: f32 = 0.0;
            let mut sm_bass: f32 = 0.0;
            let mut sm_punch: f32 = 0.0;
            let mut drop_val: f32 = 0.0;
            let mut hue: f32 = 175.0;
            let mut beat_cooldown: u8 = 0;

            while state.active.load(Ordering::Relaxed) {
                if stdout.read_exact(&mut buf).is_err() {
                    break;
                }

                let mut sub_sq: f32 = 0.0;
                let mut kick_sq: f32 = 0.0;

                for chunk in buf.chunks_exact(2) {
                    let s = i16::from_le_bytes([chunk[0], chunk[1]]) as f32 / 32768.0;
                    lp_sub += LP_SUB_ALPHA * (s - lp_sub);
                    lp_kick += LP_KICK_ALPHA * (s - lp_kick);
                    sub_sq += lp_sub * lp_sub;
                    kick_sq += lp_kick * lp_kick;
                }

                let sub_rms = (sub_sq / SAMPLES as f32).sqrt();
                let kick_rms = (kick_sq / SAMPLES as f32).sqrt();
                // Weighted bass energy: deep sub-bass + punchy kick
                let energy = sub_rms * 0.58 + kick_rms * 0.42;

                if energy < 0.002 {
                    sm_bass *= 0.70;
                    sm_punch *= 0.65;
                    drop_val *= 0.65;
                } else {
                    if energy > adaptive_peak {
                        adaptive_peak = adaptive_peak * 0.35 + energy * 0.65;
                    } else {
                        adaptive_peak = (adaptive_peak * 0.988).max(0.035);
                    }

                    let norm = (energy / adaptive_peak).clamp(0.0, 1.0);
                    // Snappy attack, musical decay
                    if norm > sm_bass {
                        sm_bass = sm_bass * 0.18 + norm * 0.82;
                    } else {
                        sm_bass = sm_bass * 0.78 + norm * 0.22;
                    }

                    // Transient kick punch: detects upward onset delta
                    let onset = (energy - prev_energy).max(0.0);
                    let onset_norm = (onset / (adaptive_peak * 0.42)).clamp(0.0, 1.0);
                    if onset_norm > sm_punch {
                        sm_punch = sm_punch * 0.12 + onset_norm * 0.88;
                    } else {
                        sm_punch = sm_punch * 0.72 + onset_norm * 0.28;
                    }

                    // Step hue on strong kicks (with short cooldown so it doesn't jitter)
                    if beat_cooldown > 0 {
                        beat_cooldown -= 1;
                    } else if onset_norm > 0.55 && norm > 0.45 {
                        hue = (hue + 42.0) % 360.0;
                        beat_cooldown = 7; // ~175ms
                    }

                    // Beat-drop flash: big surge above rolling average
                    if energy > 0.025 && energy > rolling_avg * 1.52 && onset_norm > 0.48 {
                        drop_val = 1.0;
                    } else {
                        drop_val *= 0.68;
                        if drop_val < 0.02 {
                            drop_val = 0.0;
                        }
                    }

                    rolling_avg = rolling_avg * 0.94 + energy * 0.06;
                }
                prev_energy = energy;

                state
                    .bass
                    .store((sm_bass * 1000.0).round().clamp(0.0, 1000.0) as u32, Ordering::Relaxed);
                state.punch.store(
                    (sm_punch * 1000.0).round().clamp(0.0, 1000.0) as u32,
                    Ordering::Relaxed,
                );
                state.drop_flash.store(
                    (drop_val * 1000.0).round().clamp(0.0, 1000.0) as u32,
                    Ordering::Relaxed,
                );
                state
                    .beat_hue
                    .store((hue * 10.0).round() as u32 % 3600, Ordering::Relaxed);
            }

            let _ = child.kill();
            let _ = child.wait();
            state.bass.store(0, Ordering::Relaxed);
            state.punch.store(0, Ordering::Relaxed);
            state.drop_flash.store(0, Ordering::Relaxed);
        }
    });
}
