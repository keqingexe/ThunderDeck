import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { AudioBands, LightingConfig, rgbToHex } from "../types";

interface KeyboardPreviewProps {
  config: LightingConfig;
  cpuTemp: number;
  audioBands?: AudioBands;
  ambilightRgb?: [number, number, number];
}

const ROWS = [
  ["ESC", "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12", "DEL"],
  ["~", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "=", "BKSP"],
  ["TAB", "Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "[", "]", "\\"],
  ["CAPS", "A", "S", "D", "F", "G", "H", "J", "K", "L", ";", "'", "ENTER"],
  ["SHIFT", "Z", "X", "C", "V", "B", "N", "M", ",", ".", "/", "SHIFT"],
  ["CTRL", "FN", "WIN", "ALT", "SPACE", "ALT", "CTRL", "←", "↑↓", "→"],
];

function hslToRgb(h: number): [number, number, number] {
  const c = 1;
  const x = 1 - Math.abs(((h / 60) % 2) - 1);
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

export const KeyboardPreview: React.FC<KeyboardPreviewProps> = ({
  config,
  cpuTemp,
  audioBands,
  ambilightRgb,
}) => {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (
      config.kbd_effect === "static" ||
      config.kbd_effect === "audio_reactive" ||
      config.kbd_effect === "audio_multiband" ||
      config.kbd_effect === "ambilight"
    )
      return;
    const id = setInterval(() => {
      setTick((t) => (t + config.kbd_speed * 2.5) % 3600);
    }, 50);
    return () => clearInterval(id);
  }, [config.kbd_effect, config.kbd_speed]);

  let r = config.kbd_r;
  let g = config.kbd_g;
  let b = config.kbd_b;
  let intensity = config.kbd_brightness / 4;

  if (config.kbd_effect === "breathing") {
    const wave = 0.2 + 0.8 * (0.5 * (1 + Math.sin(tick * 0.05)));
    intensity *= wave;
  } else if (config.kbd_effect === "rainbow") {
    [r, g, b] = hslToRgb(tick % 360);
  } else if (config.kbd_effect === "cyber_pulse") {
    const t = 0.5 * (1 + Math.sin(tick * 0.05));
    r = Math.round(config.kbd_r + (config.kbd_secondary_r - config.kbd_r) * t);
    g = Math.round(config.kbd_g + (config.kbd_secondary_g - config.kbd_g) * t);
    b = Math.round(config.kbd_b + (config.kbd_secondary_b - config.kbd_b) * t);
  } else if (config.kbd_effect === "temp_reactive") {
    if (cpuTemp <= 45) {
      [r, g, b] = [66, 245, 227];
    } else if (cpuTemp <= 70) {
      const t = (cpuTemp - 45) / 25;
      r = Math.round(66 + (245 - 66) * t);
      g = Math.round(245 + (158 - 245) * t);
      b = Math.round(227 + (11 - 227) * t);
    } else {
      [r, g, b] = [239, 35, 60];
    }
  } else if (config.kbd_effect === "ambilight" && ambilightRgb) {
    [r, g, b] = ambilightRgb;
  } else if (config.kbd_effect === "audio_reactive") {
    const bass = audioBands?.bass ?? 0;
    const sens = 0.55 + config.kbd_speed * 0.14;
    const beat = Math.min(1, bass * sens);
    const mix = Math.pow(beat, 1.35);
    r = Math.round(config.kbd_r + (config.kbd_secondary_r - config.kbd_r) * mix);
    g = Math.round(config.kbd_g + (config.kbd_secondary_g - config.kbd_g) * mix);
    b = Math.round(config.kbd_b + (config.kbd_secondary_b - config.kbd_b) * mix);
    intensity *= 0.14 + 0.86 * beat;
  } else if (config.kbd_effect === "audio_multiband") {
    const sens = 0.6 + config.kbd_speed * 0.15;
    const bass = Math.min(1, (audioBands?.bass ?? 0) * sens);
    const mid = Math.min(1, (audioBands?.mid ?? 0) * sens);
    const treble = Math.min(1, (audioBands?.treble ?? 0) * sens);
    r = Math.min(255, Math.round(bass * 255 + mid * 168 + treble * 40));
    g = Math.min(255, Math.round(bass * 35 + mid * 70 + treble * 245));
    b = Math.min(255, Math.round(bass * 70 + mid * 255 + treble * 235));
    intensity *= Math.max(0.16, Math.max(bass, mid, treble));
  }

  const activeHex = rgbToHex(r, g, b);
  const glowAlpha = Math.max(0.06, intensity * 0.85);

  return (
    <div className="glass-card rounded-2xl p-5 relative overflow-hidden">
      {/* Under-glow */}
      <div
        className="absolute inset-x-10 bottom-2 h-24 rounded-full blur-3xl pointer-events-none transition-colors duration-150"
        style={{
          background: activeHex,
          opacity: glowAlpha * 0.45,
        }}
      />

      <div className="flex items-center justify-between mb-3 relative z-10">
        <div>
          <span className="text-xs font-semibold uppercase tracking-widest text-slate-400">
            Canlı Klavye Önizlemesi
          </span>
          <div className="text-xs text-slate-500 mt-0.5">
            Thunderobot RS • Uniwill Multicolor Backlight
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span
            className="w-3 h-3 rounded-full"
            style={{
              background: activeHex,
              boxShadow: `0 0 12px ${activeHex}`,
            }}
          />
          <span className="text-xs font-mono text-slate-300 uppercase">
            {activeHex}
          </span>
        </div>
      </div>

      <div className="bg-[#070b14]/90 border border-slate-800/80 rounded-xl p-3 space-y-1.5 relative z-10">
        {ROWS.map((row, rowIdx) => (
          <div key={rowIdx} className="flex gap-1.5">
            {row.map((key, keyIdx) => {
              const isSpace = key === "SPACE";
              const isWide =
                key === "BKSP" ||
                key === "ENTER" ||
                key === "SHIFT" ||
                key === "TAB" ||
                key === "CAPS";
              return (
                <motion.div
                  key={`${rowIdx}-${keyIdx}`}
                  whileHover={{ y: 1, scale: 0.96 }}
                  className={`h-8 rounded-md flex items-center justify-center text-[10px] font-semibold tracking-wide transition-colors duration-150 ${
                    isSpace
                      ? "flex-[5.5]"
                      : isWide
                      ? "flex-[1.7]"
                      : "flex-1"
                  }`}
                  style={{
                    background: "rgba(15, 23, 42, 0.92)",
                    color: intensity > 0.05 ? activeHex : "#475569",
                    border: `1px solid rgba(${r}, ${g}, ${b}, ${glowAlpha * 0.65})`,
                    boxShadow:
                      intensity > 0.05
                        ? `inset 0 -2px 6px rgba(${r}, ${g}, ${b}, ${glowAlpha * 0.35}), 0 0 8px rgba(${r}, ${g}, ${b}, ${glowAlpha * 0.25})`
                        : "none",
                  }}
                >
                  {key}
                </motion.div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
};
