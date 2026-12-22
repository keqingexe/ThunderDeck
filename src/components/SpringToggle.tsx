import React from "react";
import { motion } from "framer-motion";

export interface SpringToggleProps {
  label: string;
  desc: string;
  checked: boolean;
  accent: string;
  onChange: (val: boolean) => void;
}

export const SpringToggle: React.FC<SpringToggleProps> = ({
  label,
  desc,
  checked,
  accent,
  onChange,
}) => (
  <motion.div
    whileHover={{ y: -2 }}
    className="glass-card rounded-2xl p-4 flex items-center justify-between gap-4"
  >
    <div>
      <div className="text-sm font-semibold text-slate-100">{label}</div>
      <div className="text-xs text-slate-400 mt-0.5">{desc}</div>
    </div>
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="w-13 h-7 rounded-full p-1 transition-colors duration-200 cursor-pointer shrink-0 flex items-center"
      style={{
        background: checked ? `${accent}cc` : "rgba(30, 41, 59, 0.9)",
        boxShadow: checked ? `0 0 14px ${accent}66` : "none",
      }}
    >
      <motion.div
        layout
        transition={{ type: "spring", stiffness: 520, damping: 32 }}
        className={`w-5 h-5 rounded-full bg-white shadow-md ${
          checked ? "ml-auto" : "mr-auto"
        }`}
      />
    </button>
  </motion.div>
);
