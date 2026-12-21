import React, { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { motion } from "framer-motion";
import {
  ArrowDown,
  ArrowUp,
  Cpu,
  HardDrive,
  MemoryStick,
  Search,
  Skull,
  Wifi,
} from "lucide-react";
import { ProcessInfo, ProcessSnapshot, Telemetry } from "../types";

interface ProcessMonitorTabProps {
  telemetry: Telemetry;
  accent: string;
  onToast: (msg: string, err?: boolean) => void;
}

type SortKey = "ram_mb" | "cpu_pct" | "gpu_pct" | "vram_mb" | "io_kbps";

function formatSpeed(kbps: number): string {
  if (kbps >= 1024) return `${(kbps / 1024).toFixed(1)} MB/s`;
  return `${kbps.toFixed(0)} KB/s`;
}

export const ProcessMonitorTab: React.FC<ProcessMonitorTabProps> = ({
  telemetry,
  accent,
  onToast,
}) => {
  const [snap, setSnap] = useState<ProcessSnapshot | null>(null);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("ram_mb");

  useEffect(() => {
    const fetchProcs = () => {
      invoke<ProcessSnapshot>("get_processes")
        .then(setSnap)
        .catch(() => {});
    };
    fetchProcs();
    const id = setInterval(fetchProcs, 2000);
    return () => clearInterval(id);
  }, []);

  const sorted = useMemo(() => {
    if (!snap) return [];
    const q = search.trim().toLowerCase();
    const filtered = q
      ? snap.processes.filter(
          (p) =>
            p.name.toLowerCase().includes(q) || String(p.pid).includes(q)
        )
      : snap.processes;

    return [...filtered].sort((a, b) => b[sortBy] - a[sortBy]);
  }, [snap, search, sortBy]);

  const handleKill = async (p: ProcessInfo) => {
    try {
      await invoke("kill_process", { pid: p.pid });
      onToast(`${p.name} (PID ${p.pid}) sonlandırıldı`);
    } catch (e) {
      onToast(String(e), true);
    }
  };

  const ramPct =
    telemetry.ram_total_mb > 0
      ? (telemetry.ram_used_mb / telemetry.ram_total_mb) * 100
      : 0;
  const vramPct =
    telemetry.gpu_vram_total_mb > 0
      ? (telemetry.gpu_vram_used_mb / telemetry.gpu_vram_total_mb) * 100
      : 0;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Uygulama & Süreç Kaynak Monitörü
        </h1>
        <p className="text-xs text-slate-400 mt-0.5">
          Hangi uygulamanın ne kadar RAM, CPU, GPU, VRAM ve Disk I/O tükettiğini canlı takip et
        </p>
      </div>

      {/* Top System Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-card rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <MemoryStick size={14} className="text-sky-400" />
              Sistem RAM
            </span>
            <span className="font-mono font-bold text-white">
              {(telemetry.ram_used_mb / 1024).toFixed(1)} /{" "}
              {(telemetry.ram_total_mb / 1024).toFixed(1)} GB
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-sky-400 transition-all duration-300"
              style={{ width: `${ramPct}%` }}
            />
          </div>
        </div>

        <div className="glass-card rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <Cpu size={14} className="text-purple-400" />
              NVIDIA VRAM
            </span>
            <span className="font-mono font-bold text-white">
              {(telemetry.gpu_vram_used_mb / 1024).toFixed(1)} /{" "}
              {(telemetry.gpu_vram_total_mb / 1024).toFixed(1)} GB
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-purple-400 transition-all duration-300"
              style={{ width: `${vramPct}%` }}
            />
          </div>
        </div>

        <div className="glass-card rounded-2xl p-4 flex flex-col justify-between">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <Wifi size={14} style={{ color: accent }} />
            Canlı Ağ Trafiği
          </div>
          <div className="flex items-center justify-between text-xs font-mono mt-1">
            <span className="text-emerald-400 flex items-center gap-0.5 font-bold">
              <ArrowDown size={12} />
              {formatSpeed(telemetry.net_rx_kbps)}
            </span>
            <span className="text-amber-300 flex items-center gap-0.5 font-bold">
              <ArrowUp size={12} />
              {formatSpeed(telemetry.net_tx_kbps)}
            </span>
          </div>
        </div>

        <div className="glass-card rounded-2xl p-4 flex flex-col justify-between">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <HardDrive size={14} className="text-cyan-400" />
            Aktif Süreç
          </div>
          <div className="text-xl font-bold font-mono text-white">
            {snap?.total_processes ?? "—"}
          </div>
        </div>
      </div>

      {/* Search & Sort Controls */}
      <div className="glass-card rounded-2xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Uygulama adı veya PID ara..."
              className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl pl-8 pr-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                { k: "ram_mb", label: "RAM" },
                { k: "cpu_pct", label: "CPU" },
                { k: "gpu_pct", label: "GPU" },
                { k: "vram_mb", label: "VRAM" },
                { k: "io_kbps", label: "Disk I/O" },
              ] as { k: SortKey; label: string }[]
            ).map((btn) => (
              <button
                key={btn.k}
                onClick={() => setSortBy(btn.k)}
                className="px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer transition-colors"
                style={{
                  background:
                    sortBy === btn.k ? `${accent}26` : "rgba(30,41,59,0.7)",
                  color: sortBy === btn.k ? accent : "#94a3b8",
                  border: `1px solid ${
                    sortBy === btn.k ? `${accent}66` : "rgba(148,163,184,0.14)"
                  }`,
                }}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto max-h-[430px] overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-[#0b1220] text-slate-400 uppercase text-[10px] tracking-wider">
              <tr className="border-b border-slate-800">
                <th className="py-2.5 px-2">Uygulama</th>
                <th className="py-2.5 px-2 text-right">PID</th>
                <th className="py-2.5 px-2 text-right">RAM (MB)</th>
                <th className="py-2.5 px-2 text-right">CPU %</th>
                <th className="py-2.5 px-2 text-right">GPU %</th>
                <th className="py-2.5 px-2 text-right">VRAM</th>
                <th className="py-2.5 px-2 text-right">Disk I/O</th>
                <th className="py-2.5 px-2 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono">
              {sorted.map((p) => (
                <tr
                  key={p.pid}
                  className="hover:bg-slate-800/40 transition-colors"
                >
                  <td className="py-2 px-2 font-sans font-semibold text-slate-100 max-w-[180px] truncate">
                    {p.name}
                  </td>
                  <td className="py-2 px-2 text-right text-slate-500">
                    {p.pid}
                  </td>
                  <td className="py-2 px-2 text-right text-sky-300 font-bold">
                    {p.ram_mb.toFixed(0)} MB
                  </td>
                  <td
                    className={`py-2 px-2 text-right font-semibold ${
                      p.cpu_pct >= 30
                        ? "text-amber-400"
                        : p.cpu_pct >= 5
                        ? "text-cyan-300"
                        : "text-slate-400"
                    }`}
                  >
                    {p.cpu_pct.toFixed(1)}%
                  </td>
                  <td className="py-2 px-2 text-right text-purple-300">
                    {p.gpu_pct > 0 ? `${p.gpu_pct.toFixed(0)}%` : "—"}
                  </td>
                  <td className="py-2 px-2 text-right text-pink-300">
                    {p.vram_mb > 0 ? `${p.vram_mb} MB` : "—"}
                  </td>
                  <td className="py-2 px-2 text-right text-slate-400">
                    {p.io_kbps > 0.5 ? formatSpeed(p.io_kbps) : "—"}
                  </td>
                  <td className="py-2 px-2 text-right">
                    <motion.button
                      whileTap={{ scale: 0.9 }}
                      onClick={() => handleKill(p)}
                      title="Süreci sonlandır (SIGTERM)"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-950/60 cursor-pointer"
                    >
                      <Skull size={13} />
                    </motion.button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
