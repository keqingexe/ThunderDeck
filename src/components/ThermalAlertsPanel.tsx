import React from "react";
import { motion } from "framer-motion";
import { BellRing, Flame, Thermometer } from "lucide-react";
import { ThermalAlertConfig } from "../types";

interface ThermalAlertsPanelProps {
  config: ThermalAlertConfig;
  accent: string;
  onChange: (next: ThermalAlertConfig) => void;
  onTest: () => void;
}

export const ThermalAlertsPanel: React.FC<ThermalAlertsPanelProps> = ({
  config,
  accent,
  onChange,
  onTest,
}) => {
  return (
    <div className="glass-card rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center"
            style={{
              background: "rgba(239, 68, 68, 0.14)",
              border: "1px solid rgba(239, 68, 68, 0.4)",
            }}
          >
            <Flame size={18} className="text-red-400" />
          </div>
          <div>
            <div className="text-sm font-bold text-white">
              Masaüstü Termal Uyarıları
            </div>
            <div className="text-xs text-slate-400">
              CPU veya GPU belirlediğin sıcaklığı geçerse anında masaüstü bildirimi gönderir
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <motion.button
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={onTest}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 bg-slate-800/90 hover:bg-slate-700/90 text-slate-200 border border-slate-700 cursor-pointer"
          >
            <BellRing size={13} style={{ color: accent }} />
            Test Bildirimi
          </motion.button>

          <button
            type="button"
            onClick={() => onChange({ ...config, enabled: !config.enabled })}
            className="w-13 h-7 rounded-full p-1 transition-colors duration-200 cursor-pointer shrink-0 flex items-center"
            style={{
              background: config.enabled
                ? `${accent}cc`
                : "rgba(30, 41, 59, 0.9)",
              boxShadow: config.enabled ? `0 0 14px ${accent}66` : "none",
            }}
          >
            <motion.div
              layout
              transition={{ type: "spring", stiffness: 520, damping: 32 }}
              className={`w-5 h-5 rounded-full bg-white shadow-md ${
                config.enabled ? "ml-auto" : "mr-auto"
              }`}
            />
          </button>
        </div>
      </div>

      <div
        className={`grid grid-cols-1 md:grid-cols-3 gap-5 pt-2 transition-opacity ${
          config.enabled ? "opacity-100" : "opacity-45 pointer-events-none"
        }`}
      >
        <div>
          <div className="flex justify-between text-xs mb-1.5">
            <span className="text-slate-300 flex items-center gap-1">
              <Thermometer size={13} className="text-red-400" />
              CPU Eşiği
            </span>
            <span className="font-mono font-bold text-red-300">
              {Math.round(config.cpu_threshold)}°C
            </span>
          </div>
          <input
            type="range"
            min={70}
            max={105}
            value={Math.round(config.cpu_threshold)}
            onChange={(e) =>
              onChange({ ...config, cpu_threshold: Number(e.target.value) })
            }
            className="w-full cyber-slider"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1.5">
            <span className="text-slate-300 flex items-center gap-1">
              <Thermometer size={13} className="text-purple-400" />
              GPU Eşiği
            </span>
            <span className="font-mono font-bold text-purple-300">
              {Math.round(config.gpu_threshold)}°C
            </span>
          </div>
          <input
            type="range"
            min={65}
            max={100}
            value={Math.round(config.gpu_threshold)}
            onChange={(e) =>
              onChange({ ...config, gpu_threshold: Number(e.target.value) })
            }
            className="w-full cyber-slider"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1.5">
            <span className="text-slate-300">Bildirim Aralığı (Cooldown)</span>
            <span className="font-mono font-bold text-cyan-300">
              {config.cooldown_secs} sn
            </span>
          </div>
          <input
            type="range"
            min={15}
            max={300}
            step={15}
            value={config.cooldown_secs}
            onChange={(e) =>
              onChange({ ...config, cooldown_secs: Number(e.target.value) })
            }
            className="w-full cyber-slider"
          />
        </div>
      </div>
    </div>
  );
};
