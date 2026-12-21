import React, { useState } from "react";
import { motion } from "framer-motion";
import {
  BatteryWarning,
  Bell,
  Gamepad2,
  Layers,
  Moon,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import {
  AutomationConfig,
  AutomationRuntimeStatus,
  hexToRgb,
  HudConfig,
  HudPosition,
  PowerProfile,
  rgbToHex,
} from "../types";

interface AutomationTabProps {
  config: AutomationConfig;
  status: AutomationRuntimeStatus | null;
  profiles: PowerProfile[];
  hudVisible: boolean;
  hudConfig: HudConfig;
  accent: string;
  onChange: (next: AutomationConfig) => void;
  onHudConfigChange: (next: HudConfig) => void;
  onTestFlash: () => void;
  onToggleHud: () => void;
}

const MiniSwitch: React.FC<{
  checked: boolean;
  accent: string;
  onToggle: () => void;
}> = ({ checked, accent, onToggle }) => (
  <button
    type="button"
    onClick={onToggle}
    className="w-12 h-6 rounded-full p-1 transition-colors cursor-pointer shrink-0 flex items-center"
    style={{
      background: checked ? `${accent}cc` : "rgba(30, 41, 59, 0.9)",
      boxShadow: checked ? `0 0 12px ${accent}55` : "none",
    }}
  >
    <motion.div
      layout
      className={`w-4 h-4 rounded-full bg-white ${
        checked ? "ml-auto" : "mr-auto"
      }`}
    />
  </button>
);

export const AutomationTab: React.FC<AutomationTabProps> = ({
  config,
  status,
  profiles,
  hudVisible,
  hudConfig,
  accent,
  onChange,
  onHudConfigChange,
  onTestFlash,
  onToggleHud,
}) => {
  const [newGame, setNewGame] = useState("");

  const addGame = () => {
    const clean = newGame.trim();
    if (!clean || config.game_processes.includes(clean)) return;
    onChange({
      ...config,
      game_processes: [...config.game_processes, clean],
    });
    setNewGame("");
  };

  const removeGame = (name: string) => {
    onChange({
      ...config,
      game_processes: config.game_processes.filter((g) => g !== name),
    });
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Akıllı Otomasyon, Oyun Modu & HUD Overlay
        </h1>
        <p className="text-xs text-slate-400 mt-0.5">
          Oyun algılayıcı, bildirim flaşı, düşük pil uyarısı, boşta klavye kapatma ve oyun içi mini HUD
        </p>
      </div>

      {/* Gaming Mini HUD Card */}
      <div className="glass-card rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Layers size={20} style={{ color: accent }} />
            <div>
              <div className="text-sm font-bold text-white">
                Oyun İçi Sol Üst Köşe Mini HUD Overlay
              </div>
              <div className="text-xs text-slate-400">
                CPU, GPU, RAM, VRAM ve sıcaklıkları gösteren şeffaf, tıklamayı geçiren animasyonlu gösterge
              </div>
            </div>
          </div>
          <motion.button
            whileTap={{ scale: 0.96 }}
            onClick={onToggleHud}
            className="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
            style={{
              background: hudVisible ? `${accent}30` : "rgba(30,41,59,0.85)",
              color: hudVisible ? accent : "#e2e8f0",
              border: `1px solid ${hudVisible ? `${accent}88` : "rgba(148,163,184,0.2)"}`,
            }}
          >
            {hudVisible ? "HUD Açık — Kapat" : "Oyun HUD'u Başlat"}
          </motion.button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
          <div>
            <div className="text-xs font-semibold text-slate-200">
              Oyun Algılanınca HUD'u Sol Üstte Otomatik Aç
            </div>
            <div className="text-[11px] text-slate-400">
              Hyprland'de otomatik sol üst köşeye (252×142, çerçevesiz, pinli) sabitlenir; oyun kapanınca gizlenir
            </div>
          </div>
          <MiniSwitch
            checked={config.auto_hud_on_game}
            accent={accent}
            onToggle={() =>
              onChange({
                ...config,
                auto_hud_on_game: !config.auto_hud_on_game,
              })
            }
          />
        </div>

        {/* HUD Customization Panel */}
        <div className="pt-3 border-t border-slate-800/80 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Corner Picker */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-300">
                HUD Konumu (Köşe)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: "top_left", label: "↖ Sol Üst" },
                    { id: "top_right", label: "↗ Sağ Üst" },
                    { id: "bottom_left", label: "↙ Sol Alt" },
                    { id: "bottom_right", label: "↘ Sağ Alt" },
                  ] as { id: HudPosition; label: string }[]
                ).map((pos) => {
                  const active = hudConfig.position === pos.id;
                  return (
                    <button
                      key={pos.id}
                      type="button"
                      onClick={() =>
                        onHudConfigChange({ ...hudConfig, position: pos.id })
                      }
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors"
                      style={{
                        background: active
                          ? `${accent}26`
                          : "rgba(15,23,42,0.75)",
                        color: active ? accent : "#94a3b8",
                        border: `1px solid ${
                          active ? `${accent}77` : "rgba(148,163,184,0.14)"
                        }`,
                      }}
                    >
                      {pos.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scale Slider */}
            <div className="space-y-2">
              <div className="flex justify-between text-[11px]">
                <span className="font-semibold text-slate-300">Boyut (Ölçek)</span>
                <span className="font-mono font-bold text-cyan-300">
                  {Math.round(hudConfig.scale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.8}
                max={1.5}
                step={0.05}
                value={hudConfig.scale}
                onChange={(e) =>
                  onHudConfigChange({
                    ...hudConfig,
                    scale: Number(e.target.value),
                  })
                }
                className="w-full cyber-slider"
              />

              <div className="flex justify-between text-[11px] pt-1">
                <span className="font-semibold text-slate-300">Şeffaflık (Opaklık)</span>
                <span className="font-mono font-bold text-purple-300">
                  {Math.round(hudConfig.opacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.45}
                max={0.95}
                step={0.05}
                value={hudConfig.opacity}
                onChange={(e) =>
                  onHudConfigChange({
                    ...hudConfig,
                    opacity: Number(e.target.value),
                  })
                }
                className="w-full cyber-slider"
              />
            </div>

            {/* Visible Rows Toggles */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-300">
                Gösterilecek Satırlar
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { key: "show_fps", label: "FPS" },
                    { key: "show_cpu", label: "CPU" },
                    { key: "show_gpu", label: "GPU" },
                    { key: "show_ram", label: "RAM" },
                    { key: "show_vram", label: "VRAM" },
                    { key: "show_footer", label: "Fan & W" },
                  ] as {
                    key:
                      | "show_fps"
                      | "show_cpu"
                      | "show_gpu"
                      | "show_ram"
                      | "show_vram"
                      | "show_footer";
                    label: string;
                  }[]
                ).map((item) => {
                  const on = hudConfig[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() =>
                        onHudConfigChange({ ...hudConfig, [item.key]: !on })
                      }
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors"
                      style={{
                        background: on
                          ? `${accent}24`
                          : "rgba(15,23,42,0.65)",
                        color: on ? accent : "#64748b",
                        border: `1px solid ${
                          on ? `${accent}66` : "rgba(148,163,184,0.12)"
                        }`,
                      }}
                    >
                      {on ? "✓ " : ""}
                      {item.label}
                    </button>
                  );
                })}
              </div>
              <div className="text-[10px] text-slate-500 leading-snug pt-0.5">
                Canlı FPS için: <code className="text-slate-400">sudo pacman -S mangohud</code> ve Steam başlatma seçeneğine{" "}
                <code className="text-slate-400">MANGOHUD_CONFIG=output_folder=/tmp,autostart_log=1 mangohud %command%</code>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Auto Game Mode */}
      <div className="glass-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Gamepad2 size={20} className="text-red-400" />
            <div>
              <div className="text-sm font-bold text-white flex items-center gap-2">
                Otomatik Oyun Algılayıcı (Steam • Proton • Lutris • Wine)
                {status?.active_game && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/40">
                    Aktif: {status.active_game}
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-400">
                Herhangi bir Steam, Proton, Lutris, Wine, Heroic veya Gamescope oyunu açılınca seçime gerek kalmadan direkt algılar
              </div>
            </div>
          </div>
          <MiniSwitch
            checked={config.game_mode_enabled}
            accent={accent}
            onToggle={() =>
              onChange({
                ...config,
                game_mode_enabled: !config.game_mode_enabled,
              })
            }
          />
        </div>

        {/* Built-in Automatic Engines Badges */}
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
          {["Steam / Proton", "Lutris", "Wine (.exe)", "Heroic", "Gamescope"].map(
            (engine) => (
              <span
                key={engine}
                className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
              >
                ✓ {engine} Otomatik
              </span>
            )
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="text-[11px] text-slate-400 block mb-1">
              Oyun Açılınca Profil
            </label>
            <select
              value={config.game_profile_id}
              onChange={(e) =>
                onChange({ ...config, game_profile_id: e.target.value })
              }
              className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white"
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[11px] text-slate-400 block mb-1">
              Oyun Kapanınca Dönülecek Profil
            </label>
            <select
              value={config.normal_profile_id}
              onChange={(e) =>
                onChange({ ...config, normal_profile_id: e.target.value })
              }
              className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white"
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end justify-between gap-2">
            <div className="flex-1">
              <label className="text-[11px] text-slate-400 block mb-1">
                Oyun RGB Efekti
              </label>
              <select
                value={config.game_rgb_effect}
                onChange={(e) =>
                  onChange({ ...config, game_rgb_effect: e.target.value })
                }
                className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white"
              >
                <option value="static">Sabit Renk</option>
                <option value="breathing">Nefes Alma</option>
                <option value="ambilight">Ekran Ambilight</option>
                <option value="temp_reactive">Termal Tepki</option>
              </select>
            </div>
            <input
              type="color"
              value={rgbToHex(
                config.game_rgb_r,
                config.game_rgb_g,
                config.game_rgb_b
              )}
              onChange={(e) => {
                const rgb = hexToRgb(e.target.value);
                if (rgb) {
                  onChange({
                    ...config,
                    game_rgb_r: rgb.r,
                    game_rgb_g: rgb.g,
                    game_rgb_b: rgb.b,
                  });
                }
              }}
              title="Oyun RGB Rengi"
              className="w-9 h-9 rounded-lg cursor-pointer bg-transparent border-0"
            />
          </div>
        </div>

        {/* Optional Extra Non-Game Apps */}
        <div className="space-y-2 pt-2 border-t border-slate-800/80">
          <div className="text-[11px] text-slate-400">
            Opsiyonel Ekstra Uygulamalar (oyunlar zaten otomatik algılanır, istersen Blender/DaVinci vb. ekle):
          </div>
          <div className="flex flex-wrap gap-2">
            {config.game_processes.map((proc) => (
              <span
                key={proc}
                className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-slate-200 flex items-center gap-1.5"
              >
                {proc}
                <button
                  onClick={() => removeGame(proc)}
                  className="text-slate-500 hover:text-red-400 cursor-pointer"
                >
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2 pt-1">
            <input
              type="text"
              value={newGame}
              onChange={(e) => setNewGame(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addGame()}
              placeholder="Süreç adı ekle (örn: valorant, godot, davinci...)"
              className="flex-1 bg-slate-900/90 border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-400"
            />
            <button
              onClick={addGame}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer"
              style={{
                background: `${accent}22`,
                color: accent,
                border: `1px solid ${accent}55`,
              }}
            >
              <Plus size={14} /> Ekle
            </button>
          </div>
        </div>
      </div>

      {/* 3 Smart RGB Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Notification Flash */}
        <div className="glass-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Bell size={18} style={{ color: accent }} />
              <div>
                <div className="text-sm font-bold text-white">
                  Bildirim Flaşı
                </div>
                <div className="text-[11px] text-slate-400">
                  Herhangi bir bildirim gelince klavye 2 kez parlar
                </div>
              </div>
            </div>
            <MiniSwitch
              checked={config.notif_flash_enabled}
              accent={accent}
              onToggle={() =>
                onChange({
                  ...config,
                  notif_flash_enabled: !config.notif_flash_enabled,
                })
              }
            />
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-300">Flaş Rengi:</span>
              <input
                type="color"
                value={rgbToHex(
                  config.notif_flash_r,
                  config.notif_flash_g,
                  config.notif_flash_b
                )}
                onChange={(e) => {
                  const rgb = hexToRgb(e.target.value);
                  if (rgb) {
                    onChange({
                      ...config,
                      notif_flash_r: rgb.r,
                      notif_flash_g: rgb.g,
                      notif_flash_b: rgb.b,
                    });
                  }
                }}
                className="w-8 h-8 rounded cursor-pointer bg-transparent border-0"
              />
            </div>
            <button
              onClick={onTestFlash}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              Flaşı Test Et
            </button>
          </div>
        </div>

        {/* Low Battery RGB */}
        <div className="glass-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <BatteryWarning size={18} className="text-red-400" />
              <div>
                <div className="text-sm font-bold text-white">
                  Düşük Pil Kırmızı Nabız
                </div>
                <div className="text-[11px] text-slate-400">
                  Pil eşik altına düşünce klavye kırmızı uyarır
                </div>
              </div>
            </div>
            <MiniSwitch
              checked={config.low_battery_rgb_enabled}
              accent={accent}
              onToggle={() =>
                onChange({
                  ...config,
                  low_battery_rgb_enabled: !config.low_battery_rgb_enabled,
                })
              }
            />
          </div>

          <div className="pt-2 border-t border-slate-800/80">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-400">Uyarı Eşiği</span>
              <span className="font-mono font-bold text-red-300">
                %{config.low_battery_threshold}
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={35}
              value={config.low_battery_threshold}
              onChange={(e) =>
                onChange({
                  ...config,
                  low_battery_threshold: Number(e.target.value),
                })
              }
              className="w-full cyber-slider"
            />
          </div>
        </div>

        {/* Idle RGB Off */}
        <div className="glass-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Moon size={18} className="text-indigo-400" />
              <div>
                <div className="text-sm font-bold text-white">
                  Boşta Kalınca Klavyeyi Kapat
                </div>
                <div className="text-[11px] text-slate-400">
                  Hareket olmazsa kapatır, dokununca geri açar (Şu an: {status?.idle_secs ?? 0} sn)
                </div>
              </div>
            </div>
            <MiniSwitch
              checked={config.idle_off_enabled}
              accent={accent}
              onToggle={() =>
                onChange({
                  ...config,
                  idle_off_enabled: !config.idle_off_enabled,
                })
              }
            />
          </div>

          <div className="pt-2 border-t border-slate-800/80">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-400">Bekleme Süresi</span>
              <span className="font-mono font-bold text-indigo-300">
                {config.idle_timeout_secs < 60
                  ? `${config.idle_timeout_secs} sn`
                  : `${(config.idle_timeout_secs / 60).toFixed(1)} dk`}
              </span>
            </div>
            <input
              type="range"
              min={30}
              max={1800}
              step={30}
              value={config.idle_timeout_secs}
              onChange={(e) =>
                onChange({
                  ...config,
                  idle_timeout_secs: Number(e.target.value),
                })
              }
              className="w-full cyber-slider"
            />
          </div>
        </div>

        {/* Beat-Drop Flash Color & Club Mode */}
        <div className="glass-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Sparkles size={18} className="text-amber-400" />
              <div>
                <div className="text-sm font-bold text-white">
                  Müzik Bas Pro Ayarları
                </div>
                <div className="text-[11px] text-slate-400">
                  Beat-drop flaş rengi ve ritimle renk değiştiren Club modu
                </div>
              </div>
            </div>
            <MiniSwitch
              checked={config.music_bass_club_mode}
              accent={accent}
              onToggle={() =>
                onChange({
                  ...config,
                  music_bass_club_mode: !config.music_bass_club_mode,
                })
              }
            />
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
            <span className="text-xs text-slate-300">
              {config.music_bass_club_mode
                ? "Club Modu Açık (Her basta renk değişir) • Drop Rengi:"
                : "Beat-Drop Flaş Rengi:"}
            </span>
            <input
              type="color"
              value={rgbToHex(
                config.drop_flash_r,
                config.drop_flash_g,
                config.drop_flash_b
              )}
              onChange={(e) => {
                const rgb = hexToRgb(e.target.value);
                if (rgb) {
                  onChange({
                    ...config,
                    drop_flash_r: rgb.r,
                    drop_flash_g: rgb.g,
                    drop_flash_b: rgb.b,
                  });
                }
              }}
              className="w-9 h-9 rounded-lg cursor-pointer bg-transparent border-0"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
