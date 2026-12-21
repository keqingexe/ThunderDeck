use serde::{Deserialize, Serialize};
use std::io::Read;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Arc;
use std::time::Duration;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, Default)]
pub struct AudioBands {
    pub bass: f32,
    pub mid: f32,
    pub treble: f32,
    pub drop_flash: f32,
}

/// Shared PipeWire 3-band energy levels (0..=1000) + beat-drop detector
pub struct AudioReactiveState {
    pub bass: AtomicU32,
    pub mid: AtomicU32,
    pub treble: AtomicU32,
    pub drop_flash: AtomicU32,
    pub active: AtomicBool,
}

impl Default for AudioReactiveState {
    fn default() -> Self {
        Self {
            bass: AtomicU32::new(0),
            mid: AtomicU32::new(0),
            treble: AtomicU32::new(0),
            drop_flash: AtomicU32::new(0),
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
            mid: (self.mid.load(Ordering::Relaxed) as f32 / 1000.0).clamp(0.0, 1.0),
            treble: (self.treble.load(Ordering::Relaxed) as f32 / 1000.0).clamp(0.0, 1.0),
            drop_flash: (self.drop_flash.load(Ordering::Relaxed) as f32 / 1000.0).clamp(0.0, 1.0),
        }
    }
}

fn spawn_capture_process() -> Option<Child> {
    if let Ok(child) = Command::new("parec")
        .args([
            "--format=s16le",
            "--rate=16000",
            "--channels=1",
            "--latency-msec=28",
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

/// Runs a lightweight background thread that only spawns `parec` while `active == true`.
/// Splits PCM into Bass (<180Hz), Mid (180-2000Hz), and Treble (>2000Hz) + Beat-Drop spike.
pub fn spawn_audio_monitor(state: Arc<AudioReactiveState>) {
    std::thread::spawn(move || {
        const SAMPLES: usize = 512; // 32ms @ 16kHz (~31 FPS)
        let mut buf = [0u8; SAMPLES * 2];

        // 1st-order crossover alphas @ 16kHz:
        // Low cutoff ~180Hz => alpha ~0.066
        // Mid/High cutoff ~2000Hz => alpha ~0.44
        const LP_BASS_ALPHA: f32 = 0.066;
        const LP_MID_ALPHA: f32 = 0.44;

        loop {
            if !state.active.load(Ordering::Relaxed) {
                state.bass.store(0, Ordering::Relaxed);
                state.mid.store(0, Ordering::Relaxed);
                state.treble.store(0, Ordering::Relaxed);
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

            let mut lp_bass: f32 = 0.0;
            let mut lp_mid: f32 = 0.0;

            let mut peak_bass: f32 = 0.06;
            let mut peak_mid: f32 = 0.05;
            let mut peak_treble: f32 = 0.04;

            let mut sm_bass: f32 = 0.0;
            let mut sm_mid: f32 = 0.0;
            let mut sm_treble: f32 = 0.0;
            let mut bass_avg: f32 = 0.05;
            let mut drop_val: f32 = 0.0;

            while state.active.load(Ordering::Relaxed) {
                if stdout.read_exact(&mut buf).is_err() {
                    break;
                }

                let mut bass_sq: f32 = 0.0;
                let mut mid_sq: f32 = 0.0;
                let mut treble_sq: f32 = 0.0;

                for chunk in buf.chunks_exact(2) {
                    let s = i16::from_le_bytes([chunk[0], chunk[1]]) as f32 / 32768.0;
                    lp_bass += LP_BASS_ALPHA * (s - lp_bass);
                    lp_mid += LP_MID_ALPHA * (s - lp_mid);

                    let bass_s = lp_bass;
                    let mid_s = lp_mid - lp_bass;
                    let treble_s = s - lp_mid;

                    bass_sq += bass_s * bass_s;
                    mid_sq += mid_s * mid_s;
                    treble_sq += treble_s * treble_s;
                }

                let b_rms = (bass_sq / SAMPLES as f32).sqrt();
                let m_rms = (mid_sq / SAMPLES as f32).sqrt();
                let t_rms = (treble_sq / SAMPLES as f32).sqrt();

                let update_band = |rms: f32, peak: &mut f32, sm: &mut f32| -> f32 {
                    if rms < 0.002 {
                        *sm *= 0.72;
                    } else {
                        if rms > *peak {
                            *peak = *peak * 0.4 + rms * 0.6;
                        } else {
                            *peak = (*peak * 0.986).max(0.035);
                        }
                        let norm = (rms / *peak).clamp(0.0, 1.0);
                        if norm > *sm {
                            *sm = *sm * 0.24 + norm * 0.76;
                        } else {
                            *sm = *sm * 0.74 + norm * 0.26;
                        }
                    }
                    *sm
                };

                let nb = update_band(b_rms, &mut peak_bass, &mut sm_bass);
                let nm = update_band(m_rms, &mut peak_mid, &mut sm_mid);
                let nt = update_band(t_rms, &mut peak_treble, &mut sm_treble);

                // Beat-drop detector: sudden bass surge > 1.55x rolling average
                if b_rms > 0.03 && b_rms > bass_avg * 1.58 {
                    drop_val = 1.0;
                } else {
                    drop_val *= 0.70;
                    if drop_val < 0.02 {
                        drop_val = 0.0;
                    }
                }
                bass_avg = bass_avg * 0.94 + b_rms * 0.06;

                state
                    .bass
                    .store((nb * 1000.0).round().clamp(0.0, 1000.0) as u32, Ordering::Relaxed);
                state
                    .mid
                    .store((nm * 1000.0).round().clamp(0.0, 1000.0) as u32, Ordering::Relaxed);
                state.treble.store(
                    (nt * 1000.0).round().clamp(0.0, 1000.0) as u32,
                    Ordering::Relaxed,
                );
                state.drop_flash.store(
                    (drop_val * 1000.0).round().clamp(0.0, 1000.0) as u32,
                    Ordering::Relaxed,
                );
            }

            let _ = child.kill();
            let _ = child.wait();
            state.bass.store(0, Ordering::Relaxed);
            state.mid.store(0, Ordering::Relaxed);
            state.treble.store(0, Ordering::Relaxed);
            state.drop_flash.store(0, Ordering::Relaxed);
        }
    });
}
