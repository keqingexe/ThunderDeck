import React from "react";
import { motion } from "framer-motion";

interface FanTurbineProps {
  label: string;
  rpm: number;
  pwmPct: number;
  accent: string;
}

export const FanTurbine: React.FC<FanTurbineProps> = ({
  label,
  rpm,
  pwmPct,
  accent,
}) => {
  // Higher RPM => faster rotation duration
  const durationSec = rpm > 100 ? Math.max(0.28, 4200 / rpm) : 0;
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (Math.min(100, pwmPct) / 100) * circumference;

  return (
    <motion.div
      whileHover={{ y: -3, scale: 1.01 }}
      transition={{ type: "spring", stiffness: 320, damping: 22 }}
      className="glass-card rounded-2xl p-5 flex items-center gap-5 relative overflow-hidden"
    >
      <div
        className="absolute -right-8 -top-8 w-28 h-28 rounded-full blur-3xl opacity-20 pointer-events-none"
        style={{ background: accent }}
      />

      <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
        {/* Outer PWM Progress Ring */}
        <svg className="w-24 h-24 -rotate-90" viewBox="0 0 100 100">
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="rgba(148,163,184,0.12)"
            strokeWidth="5"
          />
          <motion.circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke={accent}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            animate={{ strokeDashoffset: dashOffset }}
            transition={{ type: "spring", stiffness: 120, damping: 20 }}
            style={{ filter: `drop-shadow(0 0 6px ${accent})` }}
          />
        </svg>

        {/* Spinning Fan Blades */}
        <svg
          className={`w-14 h-14 absolute ${rpm > 100 ? "fan-spin" : ""}`}
          style={{
            animationDuration: durationSec > 0 ? `${durationSec.toFixed(2)}s` : "0s",
          }}
          viewBox="0 0 64 64"
        >
          <g fill={accent} opacity="0.88">
            {[0, 60, 120, 180, 240, 300].map((deg) => (
              <path
                key={deg}
                d="M32 32 C35 18, 46 10, 50 18 C52 24, 42 30, 32 32 Z"
                transform={`rotate(${deg} 32 32)`}
              />
            ))}
          </g>
          <circle cx="32" cy="32" r="7" fill="#0b1120" stroke={accent} strokeWidth="2.5" />
          <circle cx="32" cy="32" r="2.2" fill={accent} />
        </svg>
      </div>

      <div className="flex flex-col min-w-0">
        <span className="text-xs uppercase tracking-widest text-slate-400 font-semibold">
          {label}
        </span>
        <div className="flex items-baseline gap-1.5 mt-1">
          <motion.span
            key={rpm}
            initial={{ opacity: 0.75, y: -2 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-3xl font-bold tracking-tight text-white tabular-nums"
          >
            {rpm}
          </motion.span>
          <span className="text-xs font-medium text-slate-400">RPM</span>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <span
            className="text-xs font-semibold px-2 py-0.5 rounded-full"
            style={{
              background: `${accent}20`,
              color: accent,
              border: `1px solid ${accent}40`,
            }}
          >
            PWM {pwmPct}%
          </span>
          <span className="text-xs text-slate-500">
            {rpm === 0 ? "Sessiz (0 RPM)" : rpm > 4200 ? "Yüksek Devir" : "Aktif Soğutma"}
          </span>
        </div>
      </div>
    </motion.div>
  );
};
