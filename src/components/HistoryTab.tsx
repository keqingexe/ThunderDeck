import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Flame, History, Trash2, Wind, Zap } from "lucide-react";
import { SessionHistoryReport } from "../types";

interface HistoryTabProps {
  accent: string;
  onToast: (msg: string, err?: boolean) => void;
}

function buildPolyline(
  values: number[],
  width: number,
  height: number,
  minVal: number,
  maxVal: number
): string {
  if (values.length < 2) return "";
  const range = Math.max(1, maxVal - minVal);
  return values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const norm = Math.max(0, Math.min(1, (v - minVal) / range));
      const y = height - norm * (height - 14) - 7;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

export const HistoryTab: React.FC<HistoryTabProps> = ({ accent, onToast }) => {
  const [report, setReport] = useState<SessionHistoryReport | null>(null);

  const fetchHistory = () => {
    invoke<SessionHistoryReport>("get_session_history")
      .then(setReport)
      .catch(() => {});
  };

  useEffect(() => {
    fetchHistory();
    const id = setInterval(fetchHistory, 5000);
    return () => clearInterval(id);
  }, []);

  const handleClear = async () => {
    await invoke("clear_session_history");
    fetchHistory();
    onToast("Oturum geçmişi temizlendi");
  };

  const pts = report?.points ?? [];
  const W = 720;
  const H = 170;

  const cpuPoly = buildPolyline(
    pts.map((p) => p.cpu_temp),
    W,
    H,
    30,
    105
  );
  const gpuPoly = buildPolyline(
    pts.map((p) => p.gpu_temp),
    W,
    H,
    30,
    105
  );
  const powerPoly = buildPolyline(
    pts.map((p) => p.gpu_power_w),
    W,
    H,
    0,
    120
  );
  const fanPoly = buildPolyline(
    pts.map((p) => Math.max(p.fan1_rpm, p.fan2_rpm)),
    W,
    H,
    0,
    6000
  );

  const dangerY = H - ((90 - 30) / 75) * (H - 14) - 7;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Isı & Performans Kayıt Geçmişi (Son 1 Saat)
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Her 5 saniyede kaydedilen CPU/GPU sıcaklık, GPU Watt ve Fan RPM oturum grafikleri
          </p>
        </div>
        <button
          onClick={handleClear}
          className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800/80 hover:bg-red-950/60 hover:text-red-300 border border-slate-700 flex items-center gap-1.5 cursor-pointer"
        >
          <Trash2 size={14} />
          Geçmişi Sıfırla
        </button>
      </div>

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-card rounded-2xl p-4">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <Flame size={14} style={{ color: accent }} />
            Max CPU Sıcaklığı
          </div>
          <div className="text-2xl font-bold font-mono text-white mt-1">
            {report ? `${report.max_cpu_temp.toFixed(0)}°C` : "—"}
          </div>
          <div className="text-[11px] text-slate-500">
            Ort: {report ? `${report.avg_cpu_temp.toFixed(1)}°C` : "—"}
          </div>
        </div>

        <div className="glass-card rounded-2xl p-4">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <Flame size={14} className="text-purple-400" />
            Max GPU Sıcaklığı
          </div>
          <div className="text-2xl font-bold font-mono text-white mt-1">
            {report ? `${report.max_gpu_temp.toFixed(0)}°C` : "—"}
          </div>
          <div className="text-[11px] text-slate-500">NVIDIA RTX 5060</div>
        </div>

        <div className="glass-card rounded-2xl p-4">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <Zap size={14} className="text-amber-400" />
            Ort. GPU Gücü
          </div>
          <div className="text-2xl font-bold font-mono text-white mt-1">
            {report ? `${report.avg_gpu_power_w.toFixed(1)} W` : "—"}
          </div>
          <div className="text-[11px] text-slate-500">Oturum ortalaması</div>
        </div>

        <div className="glass-card rounded-2xl p-4">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <Wind size={14} className="text-cyan-400" />
            Max Fan Hızı
          </div>
          <div className="text-2xl font-bold font-mono text-white mt-1">
            {report ? `${report.max_fan_rpm} RPM` : "—"}
          </div>
          <div className="text-[11px] text-slate-500">
            {pts.length} örnek ({report?.duration_mins ?? 0} dk)
          </div>
        </div>
      </div>

      {/* Temperature Chart */}
      <div className="glass-card rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-white flex items-center gap-2">
            <History size={15} style={{ color: accent }} />
            Sıcaklık Grafiği (30°C – 105°C)
          </span>
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5 text-cyan-300">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400" /> CPU °C
            </span>
            <span className="flex items-center gap-1.5 text-purple-300">
              <span className="w-2.5 h-2.5 rounded-full bg-purple-400" /> GPU °C
            </span>
            <span className="text-red-400/80">--- 90°C Eşik</span>
          </div>
        </div>

        {pts.length < 2 ? (
          <div className="h-40 flex items-center justify-center text-xs text-slate-500">
            Veri toplanıyor (en az 10 saniye açık kalmalı)...
          </div>
        ) : (
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-44 overflow-visible">
            <line
              x1={0}
              y1={dangerY}
              x2={W}
              y2={dangerY}
              stroke="rgba(239,68,68,0.45)"
              strokeDasharray="6 6"
              strokeWidth="1.2"
            />
            <polyline
              fill="none"
              stroke={accent}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={cpuPoly}
            />
            <polyline
              fill="none"
              stroke="#a855f7"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={gpuPoly}
            />
          </svg>
        )}
      </div>

      {/* GPU Power & Fan RPM Chart */}
      <div className="glass-card rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-white">
            GPU Güç (0–120 W) & Fan Hızı (0–6000 RPM)
          </span>
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5 text-amber-300">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> GPU Watt
            </span>
            <span className="flex items-center gap-1.5 text-emerald-300">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" /> Max Fan RPM
            </span>
          </div>
        </div>

        {pts.length < 2 ? (
          <div className="h-36 flex items-center justify-center text-xs text-slate-500">
            Grafik için birkaç örnek bekleniyor...
          </div>
        ) : (
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-40 overflow-visible">
            <polyline
              fill="none"
              stroke="#f59e0b"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={powerPoly}
            />
            <polyline
              fill="none"
              stroke="#34d399"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={fanPoly}
            />
          </svg>
        )}
      </div>
    </div>
  );
};
