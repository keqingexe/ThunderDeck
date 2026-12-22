import React from "react";
import { motion } from "framer-motion";
import {
  BatteryCharging,
  Gauge,
  Keyboard,
  Layers,
  Wind,
} from "lucide-react";
import {
  COLOR_PRESETS,
  FanBoostStatus,
  LightingConfig,
  PowerLiveStatus,
  PowerProfilesStore,
  Telemetry,
} from "../types";
import { FanTurbine } from "./FanTurbine";
import { RadialGauge } from "./RadialGauge";

export interface DashboardTabProps {
  telemetry: Telemetry;
  cpuHistory: number[];
  gpuHistory: number[];
  lighting: LightingConfig;
  fanBoost: FanBoostStatus;
  powerStore: PowerProfilesStore;
  powerLive: PowerLiveStatus | null;
  hudVisible: boolean;
  accent: string;
  onToggleHud: () => void;
  onToggleFanBoost: () => void;
  onApplyProfile: (id: string) => void;
  onUpdateLighting: (patch: Partial<LightingConfig>) => void;
  onNavigateTab: (tab: "power" | "lighting") => void;
}

export const DashboardTab: React.FC<DashboardTabProps> = ({
  telemetry,
  cpuHistory,
  gpuHistory,
  lighting,
  fanBoost,
  powerStore,
  powerLive,
  hudVisible,
  accent,
  onToggleHud,
  onToggleFanBoost,
  onApplyProfile,
  onUpdateLighting,
  onNavigateTab,
}) => (
  <div className="space-y-5">
    <div className="flex items-center justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Sistem Telemetrisi
        </h1>
        <p className="text-xs text-slate-400 mt-0.5">
          Canlı Uniwill EC sensörleri, fan hızları ve NVIDIA GPU verileri
        </p>
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={onToggleHud}
          className="glass-card px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          style={{
            borderColor: hudVisible ? `${accent}88` : undefined,
            color: hudVisible ? accent : "#cbd5e1",
          }}
        >
          <Layers size={14} />
          {hudVisible ? "HUD Açık" : "Oyun HUD"}
        </button>
        <div className="flex items-center gap-2 glass-card px-3.5 py-2 rounded-xl text-xs">
          <BatteryCharging size={15} style={{ color: accent }} />
          <span className="font-semibold text-white">
            {telemetry.battery_percent}%
          </span>
          {telemetry.battery_power_w > 0.2 && (
            <span className="text-cyan-300 font-mono">
              {telemetry.battery_power_w.toFixed(1)}W
            </span>
          )}
          {telemetry.battery_time_remaining_min !== null && (
            <span className="text-slate-400">
              • {Math.floor(telemetry.battery_time_remaining_min / 60)}s{" "}
              {telemetry.battery_time_remaining_min % 60}dk
            </span>
          )}
        </div>
      </div>
    </div>

    {/* CPU & GPU Gauges */}
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <RadialGauge
        title="İşlemci (CPU)"
        subtitle={telemetry.cpu_model}
        temp={telemetry.cpu_temp}
        usage={telemetry.cpu_usage}
        extraLabel={`${telemetry.cpu_freq_mhz} MHz`}
        history={cpuHistory}
        accent={accent}
      />
      <RadialGauge
        title="Ekran Kartı (GPU)"
        subtitle={telemetry.gpu_name}
        temp={telemetry.gpu_temp}
        usage={telemetry.gpu_usage}
        extraLabel={`${telemetry.gpu_power_w.toFixed(1)} W`}
        history={gpuHistory}
        accent="#a855f7"
      />
    </div>

    {/* NVIDIA GPU Extended Telemetry & RAM Strip */}
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <div className="glass-card rounded-2xl p-3.5 text-xs">
        <div className="text-slate-400">NVIDIA Saat / Bellek</div>
        <div className="font-mono font-bold text-purple-300 text-sm mt-0.5">
          {telemetry.gpu_clock_mhz} / {telemetry.gpu_mem_clock_mhz} MHz
        </div>
        <div className="text-[10px] text-slate-500 mt-0.5">
          P-State: {telemetry.gpu_pstate} • Max {telemetry.gpu_power_max_w.toFixed(0)}W
        </div>
      </div>
      <div className="glass-card rounded-2xl p-3.5 text-xs">
        <div className="text-slate-400">GPU VRAM Kullanımı</div>
        <div className="font-mono font-bold text-pink-300 text-sm mt-0.5">
          {(telemetry.gpu_vram_used_mb / 1024).toFixed(2)} /{" "}
          {(telemetry.gpu_vram_total_mb / 1024).toFixed(1)} GB
        </div>
        <div className="text-[10px] text-slate-500 mt-0.5">
          Hibrit GPU: {telemetry.prime_run_available ? "prime-run Hazır" : "Standart"}
        </div>
      </div>
      <div className="glass-card rounded-2xl p-3.5 text-xs">
        <div className="text-slate-400">Sistem RAM</div>
        <div className="font-mono font-bold text-sky-300 text-sm mt-0.5">
          {(telemetry.ram_used_mb / 1024).toFixed(1)} /{" "}
          {(telemetry.ram_total_mb / 1024).toFixed(1)} GB
        </div>
        <div className="text-[10px] text-slate-500 mt-0.5">
          Ağ: ↓{telemetry.net_rx_kbps.toFixed(0)} / ↑{telemetry.net_tx_kbps.toFixed(0)} KB/s
        </div>
      </div>
      <div className="glass-card rounded-2xl p-3.5 text-xs">
        <div className="text-slate-400">Pil Gücü & Tahmin</div>
        <div className="font-mono font-bold text-emerald-300 text-sm mt-0.5">
          {telemetry.battery_power_w > 0.1
            ? `${telemetry.battery_power_w.toFixed(1)} W`
            : telemetry.battery_status}
        </div>
        <div className="text-[10px] text-slate-500 mt-0.5">
          {telemetry.battery_time_remaining_min !== null
            ? `Kalan: ${Math.floor(telemetry.battery_time_remaining_min / 60)} sa ${
                telemetry.battery_time_remaining_min % 60
              } dk`
            : `Mod: ${telemetry.charge_type}`}
        </div>
      </div>
    </div>

    {/* Dual Spinning Fan Turbines */}
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      <FanTurbine
        label="Ana Fan (CPU)"
        rpm={telemetry.fan1_rpm}
        pwmPct={telemetry.fan1_pwm_pct}
        accent={fanBoost.enabled ? "#ef4444" : accent}
      />
      <FanTurbine
        label="İkincil Fan (GPU)"
        rpm={telemetry.fan2_rpm}
        pwmPct={telemetry.fan2_pwm_pct}
        accent={fanBoost.enabled ? "#f97316" : "#a855f7"}
      />
    </div>

    {/* Hardware Fan Boost Card (EC 0x0751 = 0x40 via acpi_call) */}
    <div
      className="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 border transition-colors"
      style={{
        borderColor: fanBoost.enabled ? "rgba(239, 68, 68, 0.55)" : undefined,
        boxShadow: fanBoost.enabled
          ? "0 0 24px rgba(239, 68, 68, 0.18)"
          : undefined,
      }}
    >
      <div className="flex items-center gap-3">
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center"
          style={{
            background: fanBoost.enabled
              ? "rgba(239, 68, 68, 0.2)"
              : `${accent}18`,
            border: `1px solid ${
              fanBoost.enabled ? "rgba(239, 68, 68, 0.5)" : `${accent}44`
            }`,
          }}
        >
          <Wind
            size={20}
            className={fanBoost.enabled ? "text-red-400 animate-spin" : ""}
            style={{ color: fanBoost.enabled ? undefined : accent }}
          />
        </div>
        <div>
          <div className="text-sm font-bold text-white flex items-center gap-2">
            Donanım Fan Boost (%100 Turbo)
            {fanBoost.enabled && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/40 font-semibold">
                MAKSİMUM RPM
              </span>
            )}
          </div>
          <div className="text-xs text-slate-400">
            {fanBoost.writable
              ? "Doğrudan Uniwill EC (0x0751) üzerinden çift fanı ~5000 RPM'e çıkarır"
              : "acpi_call izni gerekli: sudo ./install-udev.sh çalıştır"}
          </div>
        </div>
      </div>
      <motion.button
        whileTap={{ scale: 0.96 }}
        onClick={onToggleFanBoost}
        className="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors"
        style={{
          background: fanBoost.enabled
            ? "rgba(239, 68, 68, 0.25)"
            : `${accent}22`,
          color: fanBoost.enabled ? "#fca5a5" : accent,
          border: `1px solid ${
            fanBoost.enabled ? "rgba(239, 68, 68, 0.65)" : `${accent}66`
          }`,
        }}
      >
        {fanBoost.enabled ? "Fan Boost Kapat (Auto)" : "🚀 Fan Boost Aç"}
      </motion.button>
    </div>

    {/* Quick Power Profile Strip */}
    {powerStore.profiles.length > 0 && (
      <div className="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Gauge size={18} style={{ color: accent }} />
          <div>
            <div className="text-sm font-semibold text-white">
              Hızlı Güç Profili
            </div>
            <div className="text-xs text-slate-400">
              {powerLive
                ? `PL1 ${powerLive.pl1_watts}W / PL2 ${powerLive.pl2_watts}W • ${powerLive.governor}`
                : "Tek tıkla özel güç profilleri arası geçiş"}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {powerStore.profiles.slice(0, 4).map((p) => {
            const active = powerStore.active_profile_id === p.id;
            return (
              <button
                key={p.id}
                onClick={() => onApplyProfile(p.id)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all"
                style={{
                  background: active ? `${accent}26` : "rgba(30,41,59,0.7)",
                  color: active ? accent : "#cbd5e1",
                  border: `1px solid ${
                    active ? `${accent}77` : "rgba(148,163,184,0.16)"
                  }`,
                }}
              >
                {p.name}
              </button>
            );
          })}
          <button
            onClick={() => onNavigateTab("power")}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white bg-slate-800/80 cursor-pointer"
          >
            Tümünü Yönet →
          </button>
        </div>
      </div>
    )}

    {/* Quick RGB Bar */}
    <div className="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <Keyboard size={18} style={{ color: accent }} />
        <div>
          <div className="text-sm font-semibold text-white">
            Hızlı Klavye RGB
          </div>
          <div className="text-xs text-slate-400">
            Aktif efekt: <span className="text-slate-200">{lighting.kbd_effect}</span> • Parlaklık {lighting.kbd_brightness}/4
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {COLOR_PRESETS.slice(0, 6).map((p) => (
          <motion.button
            key={p.hex}
            whileHover={{ scale: 1.2 }}
            whileTap={{ scale: 0.9 }}
            onClick={() =>
              onUpdateLighting({
                kbd_r: p.r,
                kbd_g: p.g,
                kbd_b: p.b,
                kbd_brightness: lighting.kbd_brightness || 4,
              })
            }
            title={p.name}
            className="w-7 h-7 rounded-full cursor-pointer border-2 border-slate-900"
            style={{
              background: p.hex,
              boxShadow:
                accent.toLowerCase() === p.hex ? `0 0 14px ${p.hex}` : "none",
            }}
          />
        ))}
        <button
          onClick={() => onNavigateTab("lighting")}
          className="ml-2 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
          style={{
            background: `${accent}22`,
            color: accent,
            border: `1px solid ${accent}44`,
          }}
        >
          Efektler →
        </button>
      </div>
    </div>
  </div>
);
