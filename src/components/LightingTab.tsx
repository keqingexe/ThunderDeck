import React from "react";
import { motion } from "framer-motion";
import { Music, Palette, Sparkles, Sun } from "lucide-react";
import {
  AudioBands,
  AutomationConfig,
  AutomationRuntimeStatus,
  COLOR_PRESETS,
  hexToRgb,
  LightingConfig,
  RgbEffect,
  rgbToHex,
} from "../types";
import { KeyboardPreview } from "./KeyboardPreview";

const EFFECTS: { id: RgbEffect; label: string; desc: string }[] = [
  { id: "static", label: "Sabit Renk", desc: "Seçili rengi sabit tutar" },
  { id: "breathing", label: "Nefes Alma", desc: "Yumuşak sinüs parlaklık dalgası" },
  { id: "rainbow", label: "Gökkuşağı", desc: "Akıcı 360° spektrum döngüsü" },
  { id: "cyber_pulse", label: "Cyber Pulse", desc: "İki neon renk arası nabız" },
  { id: "temp_reactive", label: "Termal Tepki", desc: "CPU ısısına göre renk değişimi" },
  { id: "ambilight", label: "Ekran Ambilight", desc: "Ekrandaki ortalama renge uyum" },
  { id: "audio_reactive", label: "Müzik Bas Pro", desc: "Sub-bass + Kick + Beat-Drop flaş" },
];

export interface LightingTabProps {
  lighting: LightingConfig;
  cpuTemp: number;
  audioBands: AudioBands;
  autoConfig: AutomationConfig;
  autoStatus: AutomationRuntimeStatus | null;
  hexInput: string;
  accent: string;
  onHexInputChange: (val: string) => void;
  onUpdateLighting: (patch: Partial<LightingConfig>) => void;
  onUpdateAutoConfig: (next: AutomationConfig) => void;
}

export const LightingTab: React.FC<LightingTabProps> = ({
  lighting,
  cpuTemp,
  audioBands,
  autoConfig,
  autoStatus,
  hexInput,
  accent,
  onHexInputChange,
  onUpdateLighting,
  onUpdateAutoConfig,
}) => (
  <div className="space-y-5">
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-white">
        RGB & Aydınlatma Stüdyosu
      </h1>
      <p className="text-xs text-slate-400 mt-0.5">
        Rust efekt motoru ile canlı klavye animasyonları ve renk kontrolü
      </p>
    </div>

    <KeyboardPreview
      config={lighting}
      cpuTemp={cpuTemp}
      audioBands={audioBands}
      ambilightRgb={autoStatus?.ambilight_rgb}
      clubMode={autoConfig.music_bass_club_mode}
    />

    {/* Live PipeWire Music Bass Pro Visualizer + Quick Controls */}
    {lighting.kbd_effect === "audio_reactive" && (
      <div className="glass-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Music size={18} style={{ color: accent }} />
            <div>
              <div className="text-xs font-bold text-white">
                PipeWire Müzik Bas Pro (Sub-Bass + Kick + Beat-Drop)
              </div>
              <div className="text-[11px] text-slate-400">
                Bas: {Math.round(audioBands.bass * 100)}% • Vuruş:{" "}
                {Math.round(audioBands.punch * 100)}% • Drop:{" "}
                {Math.round(audioBands.drop_flash * 100)}%
              </div>
            </div>
          </div>
          <div className="flex items-end gap-1 h-9">
            {Array.from({ length: 16 }).map((_, i) => {
              const curve = Math.sin(((i + 1) / 17) * Math.PI);
              const energy = audioBands.bass * 0.65 + audioBands.punch * 0.45;
              const h = Math.max(
                14,
                Math.min(100, energy * 130 * (0.5 + curve * 0.7))
              );
              const isDrop = audioBands.drop_flash > 0.25;
              const dropHex = rgbToHex(
                autoConfig.drop_flash_r,
                autoConfig.drop_flash_g,
                autoConfig.drop_flash_b
              );
              return (
                <div
                  key={i}
                  className="w-1.5 rounded-full transition-all duration-75"
                  style={{
                    height: `${h}%`,
                    background: isDrop
                      ? dropHex
                      : `linear-gradient(to top, ${accent}, ${rgbToHex(
                          lighting.kbd_secondary_r,
                          lighting.kbd_secondary_g,
                          lighting.kbd_secondary_b
                        )})`,
                  }}
                />
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80 text-xs">
          <button
            type="button"
            onClick={() =>
              onUpdateAutoConfig({
                ...autoConfig,
                music_bass_club_mode: !autoConfig.music_bass_club_mode,
              })
            }
            className="px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition-colors"
            style={{
              background: autoConfig.music_bass_club_mode
                ? `${accent}26`
                : "rgba(30,41,59,0.7)",
              color: autoConfig.music_bass_club_mode ? accent : "#cbd5e1",
              border: `1px solid ${
                autoConfig.music_bass_club_mode
                  ? `${accent}77`
                  : "rgba(148,163,184,0.16)"
              }`,
            }}
          >
            {autoConfig.music_bass_club_mode
              ? "✓ Club Modu (Her Basta Renk Değişir)"
              : "Club Modu: Kapalı (Çift Renk)"}
          </button>

          <div className="flex items-center gap-2">
            <span className="text-slate-400">Beat-Drop Flaş Rengi:</span>
            <input
              type="color"
              value={rgbToHex(
                autoConfig.drop_flash_r,
                autoConfig.drop_flash_g,
                autoConfig.drop_flash_b
              )}
              onChange={(e) => {
                const rgb = hexToRgb(e.target.value);
                if (rgb) {
                  onUpdateAutoConfig({
                    ...autoConfig,
                    drop_flash_r: rgb.r,
                    drop_flash_g: rgb.g,
                    drop_flash_b: rgb.b,
                  });
                }
              }}
              className="w-7 h-7 rounded cursor-pointer bg-transparent border-0"
            />
          </div>
        </div>
      </div>
    )}

    {/* Effect Selector */}
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {EFFECTS.map((ef) => {
        const active = lighting.kbd_effect === ef.id;
        return (
          <motion.button
            key={ef.id}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => onUpdateLighting({ kbd_effect: ef.id })}
            className="glass-card rounded-xl p-3 text-left cursor-pointer relative overflow-hidden"
            style={{
              borderColor: active ? `${accent}aa` : undefined,
              boxShadow: active ? `0 0 20px ${accent}25` : undefined,
            }}
          >
            <div className="flex items-center justify-between mb-1">
              <Sparkles
                size={14}
                style={{ color: active ? accent : "#64748b" }}
              />
              {active && (
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ background: accent }}
                />
              )}
            </div>
            <div className="text-xs font-bold text-white">{ef.label}</div>
            <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">
              {ef.desc}
            </div>
          </motion.button>
        );
      })}
    </div>

    {/* Color + Brightness + Speed Controls */}
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <div className="glass-card rounded-2xl p-5 space-y-4">
        <div className="text-sm font-semibold text-white flex items-center gap-2">
          <Palette size={16} style={{ color: accent }} />
          Renk Seçimi
        </div>

        <div className="flex items-center gap-3">
          <input
            type="color"
            value={accent}
            onChange={(e) => {
              const rgb = hexToRgb(e.target.value);
              if (rgb) {
                onUpdateLighting({
                  kbd_r: rgb.r,
                  kbd_g: rgb.g,
                  kbd_b: rgb.b,
                });
              }
            }}
            className="w-12 h-12 rounded-xl cursor-pointer bg-transparent border-0"
          />
          <div className="flex-1">
            <label className="text-[11px] text-slate-400 block mb-1">
              HEX Kodu
            </label>
            <input
              type="text"
              value={hexInput}
              onChange={(e) => {
                onHexInputChange(e.target.value);
                const rgb = hexToRgb(e.target.value);
                if (rgb) {
                  onUpdateLighting({
                    kbd_r: rgb.r,
                    kbd_g: rgb.g,
                    kbd_b: rgb.b,
                  });
                }
              }}
              className="w-full bg-slate-900/90 border border-slate-700/80 rounded-lg px-3 py-1.5 text-sm font-mono text-white focus:outline-none focus:border-cyan-400"
            />
          </div>
        </div>

        {(lighting.kbd_effect === "cyber_pulse" ||
          lighting.kbd_effect === "audio_reactive") && (
          <div className="flex items-center justify-between pt-2 border-t border-slate-800">
            <span className="text-xs text-slate-300">
              {lighting.kbd_effect === "audio_reactive"
                ? "Bas Vuruş (Drop) Rengi"
                : "İkinci Nabız Rengi"}
            </span>
            <input
              type="color"
              value={rgbToHex(
                lighting.kbd_secondary_r,
                lighting.kbd_secondary_g,
                lighting.kbd_secondary_b
              )}
              onChange={(e) => {
                const rgb = hexToRgb(e.target.value);
                if (rgb) {
                  onUpdateLighting({
                    kbd_secondary_r: rgb.r,
                    kbd_secondary_g: rgb.g,
                    kbd_secondary_b: rgb.b,
                  });
                }
              }}
              className="w-9 h-9 rounded-lg cursor-pointer bg-transparent border-0"
            />
          </div>
        )}

        <div className="grid grid-cols-4 gap-2 pt-1">
          {COLOR_PRESETS.map((p) => (
            <motion.button
              key={p.hex}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={() =>
                onUpdateLighting({ kbd_r: p.r, kbd_g: p.g, kbd_b: p.b })
              }
              className="flex items-center gap-2 px-2.5 py-2 rounded-xl bg-slate-900/70 border border-slate-800 hover:border-slate-600 cursor-pointer"
            >
              <span
                className="w-3.5 h-3.5 rounded-full shrink-0"
                style={{
                  background: p.hex,
                  boxShadow: `0 0 8px ${p.hex}`,
                }}
              />
              <span className="text-[11px] text-slate-200 truncate">
                {p.name.split(" ")[1] || p.name}
              </span>
            </motion.button>
          ))}
        </div>
      </div>

      <div className="glass-card rounded-2xl p-5 space-y-5">
        <div className="text-sm font-semibold text-white flex items-center gap-2">
          <Sun size={16} style={{ color: accent }} />
          Parlaklık & Efekt Hızı
        </div>

        <div>
          <div className="flex justify-between text-xs mb-2">
            <span className="text-slate-400">Klavye Parlaklığı</span>
            <span className="font-bold text-white">
              {lighting.kbd_brightness === 0
                ? "Kapalı"
                : `${lighting.kbd_brightness} / 4`}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={4}
            value={lighting.kbd_brightness}
            onChange={(e) =>
              onUpdateLighting({ kbd_brightness: Number(e.target.value) })
            }
            className="w-full cyber-slider"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-2">
            <span className="text-slate-400">
              {lighting.kbd_effect === "audio_reactive"
                ? "Bas Hassasiyeti (Gain)"
                : "Animasyon Hızı"}
            </span>
            <span className="font-bold text-white">
              {lighting.kbd_speed} / 10
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={10}
            value={lighting.kbd_speed}
            onChange={(e) =>
              onUpdateLighting({ kbd_speed: Number(e.target.value) })
            }
            className="w-full cyber-slider"
          />
        </div>

        {lighting.status_available && (
          <div className="pt-3 border-t border-slate-800/80 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">
                Lightbar / Status LED
              </span>
              <input
                type="color"
                value={rgbToHex(
                  lighting.status_r,
                  lighting.status_g,
                  lighting.status_b
                )}
                onChange={(e) => {
                  const rgb = hexToRgb(e.target.value);
                  if (rgb) {
                    onUpdateLighting({
                      status_r: rgb.r,
                      status_g: rgb.g,
                      status_b: rgb.b,
                    });
                  }
                }}
                className="w-8 h-8 rounded cursor-pointer bg-transparent border-0"
              />
            </div>
            <input
              type="range"
              min={0}
              max={200}
              value={lighting.status_brightness}
              onChange={(e) =>
                onUpdateLighting({
                  status_brightness: Number(e.target.value),
                })
              }
              className="w-full cyber-slider"
            />
          </div>
        )}
      </div>
    </div>
  </div>
);
