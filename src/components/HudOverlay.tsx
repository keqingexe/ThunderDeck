import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { motion } from "framer-motion";
import { Cpu, Flame, MemoryStick, Wind } from "lucide-react";
import { Telemetry } from "../types";

function tempColor(t: number): string {
  if (t >= 85) return "#ef4444";
  if (t >= 70) return "#f59e0b";
  return "#42f5e3";
}

export const HudOverlay: React.FC = () => {
  const [t, setT] = useState<Telemetry | null>(null);

  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";

    const poll = () => {
      invoke<Telemetry>("get_telemetry")
        .then(setT)
        .catch(() => {});
    };
    poll();
    const id = setInterval(poll, 1000);
    return () => clearInterval(id);
  }, []);

  if (!t) return null;

  const ramUsedGb = (t.ram_used_mb / 1024).toFixed(1);
  const ramTotalGb = (t.ram_total_mb / 1024).toFixed(0);
  const ramPct = t.ram_total_mb > 0 ? (t.ram_used_mb / t.ram_total_mb) * 100 : 0;

  const vramUsedGb = (t.gpu_vram_used_mb / 1024).toFixed(1);
  const vramTotalGb = (t.gpu_vram_total_mb / 1024).toFixed(0);
  const vramPct =
    t.gpu_vram_total_mb > 0 ? (t.gpu_vram_used_mb / t.gpu_vram_total_mb) * 100 : 0;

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
    <div className="space-y-0.5">
      <div className="flex items-center justify-between text-[11px] font-mono leading-none">
        <span className="flex items-center gap-1 text-slate-300 font-semibold">
          <span style={{ color }}>{icon}</span>
          {label}
        </span>
        <span className="font-bold tabular-nums" style={{ color }}>
          {right}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-slate-800/80 overflow-hidden">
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

  return (
    <div className="w-screen h-screen p-1.5 select-none pointer-events-none">
      <motion.div
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full h-full rounded-xl px-3 py-2.5 flex flex-col justify-between border border-cyan-400/35"
        style={{
          background: "rgba(6, 10, 18, 0.76)",
          backdropFilter: "blur(10px)",
          boxShadow: "0 0 18px rgba(66, 245, 227, 0.16)",
        }}
      >
        <Row
          icon={<Cpu size={11} />}
          label="CPU"
          pct={t.cpu_usage}
          right={`${Math.round(t.cpu_usage)}% • ${Math.round(t.cpu_temp)}°C`}
          color={tempColor(t.cpu_temp)}
        />
        <Row
          icon={<Flame size={11} />}
          label="GPU"
          pct={t.gpu_usage}
          right={`${Math.round(t.gpu_usage)}% • ${Math.round(t.gpu_temp)}°C`}
          color={t.gpu_temp >= 83 ? "#ef4444" : "#c084fc"}
        />
        <Row
          icon={<MemoryStick size={11} />}
          label="RAM"
          pct={ramPct}
          right={`${ramUsedGb}/${ramTotalGb}G`}
          color="#38bdf8"
        />
        <Row
          icon={<MemoryStick size={11} />}
          label="VRAM"
          pct={vramPct}
          right={`${vramUsedGb}/${vramTotalGb}G`}
          color="#f472b6"
        />

        <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 pt-0.5 border-t border-slate-800/80">
          <span className="flex items-center gap-1">
            <Wind size={10} className="text-cyan-400" />
            {t.fan1_rpm}/{t.fan2_rpm} RPM
          </span>
          <span className="text-purple-300 font-semibold">
            {t.gpu_power_w.toFixed(0)}W • {t.gpu_pstate}
          </span>
        </div>
      </motion.div>
    </div>
  );
};
