import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { motion } from "framer-motion";
import { Activity, Cpu, Flame, MemoryStick, Wind } from "lucide-react";
import { FpsInfo, HudConfig, Telemetry } from "../types";

const DEFAULT_HUD_CONFIG: HudConfig = {
  position: "top_left",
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
};

function tempColor(t: number): string {
  if (t >= 85) return "#ef4444";
  if (t >= 70) return "#f59e0b";
  return "#42f5e3";
}

function fpsColor(fps: number): string {
  if (fps >= 60) return "#34d399";
  if (fps >= 40) return "#fbbf24";
  return "#f87171";
}

export const HudOverlay: React.FC = () => {
  const [t, setT] = useState<Telemetry | null>(null);
  const [fpsInfo, setFpsInfo] = useState<FpsInfo | null>(null);
  const [cfg, setCfg] = useState<HudConfig>(DEFAULT_HUD_CONFIG);

  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";

    invoke<HudConfig>("get_hud_config")
      .then(setCfg)
      .catch(() => {});

    let unlisten: (() => void) | undefined;
    listen<HudConfig>("hud-config-updated", (event) => {
      setCfg(event.payload);
    }).then((fn) => {
      unlisten = fn;
    });

    const poll = () => {
      invoke<Telemetry>("get_telemetry")
        .then(setT)
        .catch(() => {});
      invoke<FpsInfo>("get_live_fps")
        .then(setFpsInfo)
        .catch(() => {});
    };
    poll();
    const id = setInterval(poll, 1000);
    return () => {
      clearInterval(id);
      if (unlisten) unlisten();
    };
  }, []);

  if (!t) return null;

  const ramUsedGb = (t.ram_used_mb / 1024).toFixed(1);
  const ramTotalGb = (t.ram_total_mb / 1024).toFixed(0);
  const ramPct = t.ram_total_mb > 0 ? (t.ram_used_mb / t.ram_total_mb) * 100 : 0;

  const vramUsedGb = (t.gpu_vram_used_mb / 1024).toFixed(1);
  const vramTotalGb = (t.gpu_vram_total_mb / 1024).toFixed(0);
  const vramPct =
    t.gpu_vram_total_mb > 0 ? (t.gpu_vram_used_mb / t.gpu_vram_total_mb) * 100 : 0;

  const s = Math.max(0.8, Math.min(1.5, cfg.scale || 1));
  const bgAlpha = Math.max(0.45, Math.min(0.95, cfg.opacity ?? 0.78));

  const Row = ({
    icon,
    label,
    pct,
    right,
    color,
  }: {
    icon: React.ReactNode;
    label: string;
    pct: number;
    right: string;
    color: string;
  }) => (
    <div style={{ display: "flex", flexDirection: "column", gap: `${2 * s}px` }}>
      <div
        className="flex items-center justify-between font-mono leading-none"
        style={{ fontSize: `${11 * s}px` }}
      >
        <span className="flex items-center gap-1 text-slate-300 font-semibold">
          <span style={{ color }}>{icon}</span>
          {label}
        </span>
        <span className="font-bold tabular-nums" style={{ color }}>
          {right}
        </span>
      </div>
      <div
        className="rounded-full bg-slate-800/80 overflow-hidden"
        style={{ height: `${5.5 * s}px` }}
      >
        <motion.div
          className="h-full rounded-full"
          animate={{ width: `${Math.min(100, Math.max(2, pct))}%` }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          style={{
            background: color,
            boxShadow: `0 0 8px ${color}aa`,
          }}
        />
      </div>
    </div>
  );

  const hasLiveFps = fpsInfo?.fps !== null && fpsInfo?.fps !== undefined;

  return (
    <div className="w-screen h-screen p-1 select-none pointer-events-none">
      <motion.div
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full h-full rounded-xl flex flex-col justify-between border border-cyan-400/35"
        style={{
          padding: `${8 * s}px ${11 * s}px`,
          background: `rgba(6, 10, 18, ${bgAlpha})`,
          backdropFilter: "blur(10px)",
          boxShadow: "0 0 18px rgba(66, 245, 227, 0.16)",
        }}
      >
        {cfg.show_fps && (
          <div
            className="flex items-center justify-between font-mono leading-none border-b border-slate-800/75"
            style={{ fontSize: `${12 * s}px`, paddingBottom: `${4 * s}px` }}
          >
            <span className="flex items-center gap-1 text-slate-300 font-semibold">
              <Activity
                size={Math.round(12 * s)}
                style={{ color: hasLiveFps ? fpsColor(fpsInfo!.fps!) : "#64748b" }}
              />
              FPS
            </span>
            {hasLiveFps ? (
              <span
                className="font-bold tabular-nums"
                style={{ color: fpsColor(fpsInfo!.fps!) }}
              >
                {Math.round(fpsInfo!.fps!)} FPS{" "}
                <span
                  className="text-slate-400 font-normal"
                  style={{ fontSize: `${10 * s}px` }}
                >
                  • {fpsInfo!.frametime_ms?.toFixed(1)} ms
                </span>
              </span>
            ) : (
              <span
                className="text-slate-500 font-semibold"
                style={{ fontSize: `${9.5 * s}px` }}
              >
                {fpsInfo?.mangohud_installed ? "MangoHud bekleniyor" : "MangoHud kurulu değil"}
              </span>
            )}
          </div>
        )}

        {cfg.show_cpu && (
          <Row
            icon={<Cpu size={Math.round(11 * s)} />}
            label="CPU"
            pct={t.cpu_usage}
            right={`${Math.round(t.cpu_usage)}% • ${Math.round(t.cpu_temp)}°C`}
            color={tempColor(t.cpu_temp)}
          />
        )}
        {cfg.show_gpu && (
          <Row
            icon={<Flame size={Math.round(11 * s)} />}
            label="GPU"
            pct={t.gpu_usage}
            right={`${Math.round(t.gpu_usage)}% • ${Math.round(t.gpu_temp)}°C`}
            color={t.gpu_temp >= 83 ? "#ef4444" : "#c084fc"}
          />
        )}
        {cfg.show_ram && (
          <Row
            icon={<MemoryStick size={Math.round(11 * s)} />}
            label="RAM"
            pct={ramPct}
            right={`${ramUsedGb}/${ramTotalGb}G`}
            color="#38bdf8"
          />
        )}
        {cfg.show_vram && (
          <Row
            icon={<MemoryStick size={Math.round(11 * s)} />}
            label="VRAM"
            pct={vramPct}
            right={`${vramUsedGb}/${vramTotalGb}G`}
            color="#f472b6"
          />
        )}

        {cfg.show_footer && (
          <div
            className="flex items-center justify-between font-mono text-slate-400 border-t border-slate-800/80"
            style={{ fontSize: `${10 * s}px`, paddingTop: `${3 * s}px` }}
          >
            <span className="flex items-center gap-1">
              <Wind size={Math.round(10 * s)} className="text-cyan-400" />
              {t.fan1_rpm}/{t.fan2_rpm} RPM
            </span>
            <span className="text-purple-300 font-semibold">
              {t.gpu_power_w.toFixed(0)}W • {t.gpu_pstate}
            </span>
          </div>
        )}
      </motion.div>
    </div>
  );
};
