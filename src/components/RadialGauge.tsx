import React from "react";
import { motion } from "framer-motion";

interface RadialGaugeProps {
  title: string;
  subtitle: string;
  temp: number;
  usage: number;
  extraLabel: string;
  history: number[];
  accent: string;
}

export const RadialGauge: React.FC<RadialGaugeProps> = ({
  title,
  subtitle,
  temp,
  usage,
  extraLabel,
  history,
  accent,
}) => {
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const tempPct = Math.min(100, Math.max(0, (temp / 100) * 100));
  const offset = circumference - (tempPct / 100) * circumference;

  const tempColor =
    temp >= 85 ? "#ef4444" : temp >= 70 ? "#f59e0b" : accent;

  // Build SVG sparkline path from temperature history
  const sparkPoints =
    history.length > 1
      ? history
          .map((val, idx) => {
            const x = (idx / (history.length - 1)) * 180;
            const y = 36 - Math.min(34, Math.max(2, ((val - 25) / 75) * 32));
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(" ")
      : "0,24 180,24";

  return (
    <motion.div
      whileHover={{ y: -3 }}
      transition={{ type: "spring", stiffness: 300, damping: 24 }}
      className="glass-card rounded-2xl p-5 relative overflow-hidden flex flex-col justify-between"
    >
      <div
        className="absolute -left-10 -top-10 w-36 h-36 rounded-full blur-3xl opacity-15 pointer-events-none transition-colors duration-500"
        style={{ background: tempColor }}
      />

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-widest text-slate-400">
            {title}
          </div>
          <div className="text-sm font-medium text-slate-200 truncate mt-0.5 max-w-[230px]">
            {subtitle}
          </div>
        </div>
        <span
          className="text-xs font-semibold px-2.5 py-1 rounded-full shrink-0"
          style={{
            background: `${tempColor}1a`,
            color: tempColor,
            border: `1px solid ${tempColor}44`,
          }}
        >
          {extraLabel}
        </span>
      </div>

      <div className="flex items-center gap-6 my-4">
        <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
          <svg className="w-28 h-28 -rotate-90" viewBox="0 0 120 120">
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke="rgba(148,163,184,0.12)"
              strokeWidth="8"
            />
            <motion.circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke={tempColor}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circumference}
              animate={{ strokeDashoffset: offset }}
              transition={{ type: "spring", stiffness: 100, damping: 18 }}
              style={{ filter: `drop-shadow(0 0 8px ${tempColor})` }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-2xl font-bold text-white tabular-nums">
              {temp.toFixed(0)}°C
            </span>
            <span className="text-[10px] uppercase tracking-wider text-slate-400">
              Sıcaklık
            </span>
          </div>
        </div>

        <div className="flex-1 space-y-3">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-400">Yük / Kullanım</span>
              <span className="font-semibold text-slate-100 tabular-nums">
                {usage.toFixed(0)}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-800/90 overflow-hidden">
              <motion.div
                className="h-full rounded-full"
                style={{
                  background: `linear-gradient(90deg, ${accent}, ${tempColor})`,
                  boxShadow: `0 0 10px ${tempColor}`,
                }}
                animate={{ width: `${Math.min(100, usage)}%` }}
                transition={{ type: "spring", stiffness: 140, damping: 20 }}
              />
            </div>
          </div>

          {/* Live Temp Sparkline */}
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">
              Canlı Termal Grafik
            </div>
            <svg className="w-full h-9 overflow-visible" viewBox="0 0 180 38">
              <polyline
                fill="none"
                stroke={tempColor}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={sparkPoints}
                style={{ filter: `drop-shadow(0 0 5px ${tempColor})` }}
              />
            </svg>
          </div>
        </div>
      </div>
    </motion.div>
  );
};
