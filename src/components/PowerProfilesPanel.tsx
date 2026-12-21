import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  Cpu,
  Flame,
  Gauge,
  Pencil,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { PowerLiveStatus, PowerProfile, PowerProfilesStore } from "../types";

interface PowerProfilesPanelProps {
  store: PowerProfilesStore;
  live: PowerLiveStatus | null;
  accent: string;
  onApply: (id: string) => Promise<void>;
  onSave: (profile: PowerProfile, applyAfter: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const EPP_LABELS: Record<string, string> = {
  power: "Pil Öncelikli",
  balance_power: "Dengeli Pil",
  balance_performance: "Dengeli Performans",
  performance: "Maksimum Performans",
  default: "Varsayılan",
};

const NEW_PROFILE_TEMPLATE = (): PowerProfile => ({
  id: `custom-${Date.now()}`,
  name: "Özel Profilim",
  description: "Kendi TDP ve CPU/GPU ayarlarım",
  builtin: false,
  pl1_watts: 65,
  pl2_watts: 110,
  governor: "powersave",
  epp: "balance_performance",
  turbo_boost: true,
  max_perf_pct: 100,
  ctgp_offset: 10,
  charge_type: null,
  rgb_effect: null,
});

export const PowerProfilesPanel: React.FC<PowerProfilesPanelProps> = ({
  store,
  live,
  accent,
  onApply,
  onSave,
  onDelete,
}) => {
  const [editing, setEditing] = useState<PowerProfile | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleApply = async (id: string) => {
    setBusyId(id);
    try {
      await onApply(id);
    } finally {
      setBusyId(null);
    }
  };

  const handleSave = async (applyAfter: boolean) => {
    if (!editing) return;
    const cleaned: PowerProfile = {
      ...editing,
      name: editing.name.trim() || "Özel Profil",
      pl2_watts: Math.max(editing.pl1_watts, editing.pl2_watts),
    };
    await onSave(cleaned, applyAfter);
    setEditing(null);
  };

  return (
    <div className="space-y-4">
      {/* Header + Create Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-base font-bold text-white flex items-center gap-2">
            <Gauge size={18} style={{ color: accent }} />
            Özel Güç Profilleri (Intel RAPL + CPUFreq + GPU cTGP)
          </div>
          <div className="text-xs text-slate-400 mt-0.5">
            Kendi TDP, Turbo Boost, Governor ve GPU güç profillerini oluşturup tek tıkla uygula
          </div>
        </div>
        <motion.button
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
          onClick={() => setEditing(NEW_PROFILE_TEMPLATE())}
          className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          style={{
            background: `${accent}24`,
            color: accent,
            border: `1px solid ${accent}66`,
            boxShadow: `0 0 16px ${accent}22`,
          }}
        >
          <Plus size={15} />
          Yeni Profil Oluştur
        </motion.button>
      </div>

      {/* Live Hardware Power Strip */}
      {live && (
        <div className="glass-card rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <span className="text-slate-400">Canlı PL1 / PL2: </span>
              <span className="font-mono font-bold text-white">
                {live.pl1_watts}W / {live.pl2_watts}W
              </span>
            </div>
            <div>
              <span className="text-slate-400">Governor: </span>
              <span className="font-mono font-semibold text-cyan-300">
                {live.governor}
              </span>
            </div>
            <div>
              <span className="text-slate-400">EPP: </span>
              <span className="font-mono font-semibold text-purple-300">
                {live.epp}
              </span>
            </div>
            <div>
              <span className="text-slate-400">Turbo: </span>
              <span
                className={`font-semibold ${
                  live.turbo_boost ? "text-emerald-400" : "text-amber-400"
                }`}
              >
                {live.turbo_boost ? "Açık" : "Kapalı"}
              </span>
            </div>
            <div>
              <span className="text-slate-400">Max Perf: </span>
              <span className="font-mono font-semibold text-white">
                %{live.max_perf_pct}
              </span>
            </div>
          </div>
          {!live.has_power_permission && (
            <div className="flex items-center gap-1.5 text-amber-300 text-[11px]">
              <ShieldAlert size={14} />
              <span>
                RAPL/CPU izni için{" "}
                <code className="bg-black/40 px-1 py-0.5 rounded">
                  sudo ./install-udev.sh
                </code>{" "}
                çalıştır
              </span>
            </div>
          )}
        </div>
      )}

      {/* Profile Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {store.profiles.map((p) => {
          const active = store.active_profile_id === p.id;
          return (
            <motion.div
              key={p.id}
              whileHover={{ y: -2 }}
              className="glass-card rounded-2xl p-4 flex flex-col justify-between gap-3 relative"
              style={{
                borderColor: active ? `${accent}aa` : undefined,
                boxShadow: active ? `0 0 22px ${accent}24` : undefined,
              }}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-white flex items-center gap-2">
                      {p.name}
                      {active && (
                        <span
                          className="text-[10px] px-2 py-0.5 rounded-full font-semibold"
                          style={{
                            background: `${accent}26`,
                            color: accent,
                          }}
                        >
                          Aktif
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                      {p.description}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => setEditing({ ...p })}
                      title="Düzenle"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 cursor-pointer"
                    >
                      <Pencil size={13} />
                    </button>
                    {!p.builtin && (
                      <button
                        onClick={() => onDelete(p.id)}
                        title="Sil"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-950/50 cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Spec Badges */}
                <div className="flex flex-wrap gap-1.5 mt-3 text-[10px] font-mono">
                  <span className="px-2 py-0.5 rounded-md bg-slate-900/90 border border-slate-800 text-cyan-300">
                    PL1 {p.pl1_watts}W / PL2 {p.pl2_watts}W
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-slate-900/90 border border-slate-800 text-slate-300">
                    {p.governor}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-slate-900/90 border border-slate-800 text-purple-300">
                    cTGP +{p.ctgp_offset}W
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-slate-900/90 border border-slate-800 text-slate-300">
                    Turbo: {p.turbo_boost ? "Açık" : "Kapalı"}
                  </span>
                  {p.rgb_effect && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-900/90 border border-slate-800 text-pink-300">
                      RGB: {p.rgb_effect}
                    </span>
                  )}
                </div>
              </div>

              <motion.button
                whileTap={{ scale: 0.97 }}
                disabled={busyId === p.id}
                onClick={() => handleApply(p.id)}
                className="w-full py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                style={{
                  background: active ? `${accent}30` : "rgba(30,41,59,0.75)",
                  color: active ? accent : "#e2e8f0",
                  border: `1px solid ${active ? `${accent}77` : "rgba(148,163,184,0.16)"}`,
                }}
              >
                {active ? <Check size={14} /> : <Zap size={14} />}
                {busyId === p.id
                  ? "Uygulanıyor..."
                  : active
                  ? "Tekrar Uygula"
                  : "Profili Uygula"}
              </motion.button>
            </motion.div>
          );
        })}
      </div>

      {/* Detailed Profile Editor Drawer */}
      <AnimatePresence>
        {editing && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            className="glass-card rounded-2xl p-5 border space-y-5"
            style={{ borderColor: `${accent}66` }}
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-white flex items-center gap-2">
                <Cpu size={16} style={{ color: accent }} />
                {store.profiles.some((p) => p.id === editing.id)
                  ? `Profili Düzenle: ${editing.name}`
                  : "Yeni Özel Güç Profili"}
              </div>
              <button
                onClick={() => setEditing(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Name & Description */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">
                  Profil Adı
                </label>
                <input
                  type="text"
                  value={editing.name}
                  onChange={(e) =>
                    setEditing({ ...editing, name: e.target.value })
                  }
                  placeholder="Örn: CS2 Max, Gece Kodlama..."
                  className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">
                  Kısa Açıklama
                </label>
                <input
                  type="text"
                  value={editing.description}
                  onChange={(e) =>
                    setEditing({ ...editing, description: e.target.value })
                  }
                  placeholder="Bu profili ne için kullanacaksın?"
                  className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            {/* TDP Sliders */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-slate-300 font-medium">
                    CPU PL1 (Uzun Süreli TDP)
                  </span>
                  <span className="font-mono font-bold text-cyan-300">
                    {editing.pl1_watts} W
                  </span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={140}
                  step={5}
                  value={editing.pl1_watts}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setEditing({
                      ...editing,
                      pl1_watts: v,
                      pl2_watts: Math.max(v, editing.pl2_watts),
                    });
                  }}
                  className="w-full cyber-slider"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-slate-300 font-medium">
                    CPU PL2 (Kısa Süreli Boost TDP)
                  </span>
                  <span className="font-mono font-bold text-purple-300">
                    {editing.pl2_watts} W
                  </span>
                </div>
                <input
                  type="range"
                  min={Math.max(20, editing.pl1_watts)}
                  max={180}
                  step={5}
                  value={editing.pl2_watts}
                  onChange={(e) =>
                    setEditing({ ...editing, pl2_watts: Number(e.target.value) })
                  }
                  className="w-full cyber-slider"
                />
              </div>
            </div>

            {/* Governor, EPP, Max Perf, Turbo */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-3">
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1.5">
                    CPU Governor
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {["powersave", "performance"].map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() =>
                          setEditing({
                            ...editing,
                            governor: g,
                            epp: g === "performance" ? "performance" : editing.epp,
                          })
                        }
                        className="py-2 rounded-xl text-xs font-semibold border cursor-pointer"
                        style={{
                          background:
                            editing.governor === g
                              ? `${accent}22`
                              : "rgba(15,23,42,0.7)",
                          borderColor:
                            editing.governor === g
                              ? `${accent}88`
                              : "rgba(148,163,184,0.15)",
                          color: editing.governor === g ? accent : "#cbd5e1",
                        }}
                      >
                        {g === "powersave" ? "Powersave (Akıllı)" : "Performance (Max)"}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[11px] text-slate-400 block mb-1.5">
                    Enerji / Performans Tercihi (EPP)
                  </label>
                  <select
                    disabled={editing.governor === "performance"}
                    value={
                      editing.governor === "performance"
                        ? "performance"
                        : editing.epp
                    }
                    onChange={(e) =>
                      setEditing({ ...editing, epp: e.target.value })
                    }
                    className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white focus:outline-none disabled:opacity-50"
                  >
                    {["power", "balance_power", "balance_performance", "performance"].map(
                      (epp) => (
                        <option key={epp} value={epp}>
                          {EPP_LABELS[epp] || epp} ({epp})
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-slate-300 font-medium">
                      Maksimum CPU Performansı
                    </span>
                    <span className="font-mono font-bold text-white">
                      %{editing.max_perf_pct}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={30}
                    max={100}
                    step={5}
                    value={editing.max_perf_pct}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        max_perf_pct: Number(e.target.value),
                      })
                    }
                    className="w-full cyber-slider"
                  />
                </div>

                <div className="flex items-center justify-between bg-slate-900/60 border border-slate-800 rounded-xl px-3.5 py-2.5">
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Intel Turbo Boost
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Kapatınca sıcaklık ve fan sesi ciddi düşer
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setEditing({
                        ...editing,
                        turbo_boost: !editing.turbo_boost,
                      })
                    }
                    className="w-12 h-6 rounded-full p-1 cursor-pointer flex items-center transition-colors"
                    style={{
                      background: editing.turbo_boost
                        ? `${accent}cc`
                        : "rgba(30,41,59,0.9)",
                    }}
                  >
                    <motion.div
                      layout
                      className={`w-4 h-4 rounded-full bg-white ${
                        editing.turbo_boost ? "ml-auto" : "mr-auto"
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>

            {/* GPU cTGP + Optional linked RGB & Charge mode */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-800/80">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-slate-300 flex items-center gap-1">
                    <Flame size={13} className="text-purple-400" />
                    GPU cTGP
                  </span>
                  <span className="font-mono font-bold text-purple-300">
                    +{editing.ctgp_offset} W
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={25}
                  value={editing.ctgp_offset}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      ctgp_offset: Number(e.target.value),
                    })
                  }
                  className="w-full cyber-slider"
                />
              </div>

              <div>
                <label className="text-[11px] text-slate-400 block mb-1">
                  Bağlı Pil Modu (Opsiyonel)
                </label>
                <select
                  value={editing.charge_type || ""}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      charge_type: e.target.value || null,
                    })
                  }
                  className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
                >
                  <option value="">Değiştirme</option>
                  <option value="Standard">Standard (%100)</option>
                  <option value="Long_Life">Long Life (Pil Koruma)</option>
                  <option value="Trickle">Trickle (Yavaş Şarj)</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] text-slate-400 block mb-1">
                  Bağlı RGB Efekti (Opsiyonel)
                </label>
                <select
                  value={editing.rgb_effect || ""}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      rgb_effect: e.target.value || null,
                    })
                  }
                  className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
                >
                  <option value="">Değiştirme</option>
                  <option value="static">Sabit Renk</option>
                  <option value="breathing">Nefes Alma</option>
                  <option value="rainbow">Gökkuşağı</option>
                  <option value="cyber_pulse">Cyber Pulse</option>
                  <option value="temp_reactive">Termal Tepki</option>
                  <option value="audio_reactive">Müzik Reaktif</option>
                </select>
              </div>
            </div>

            {/* Save Buttons */}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800/80 hover:bg-slate-700/80 cursor-pointer"
              >
                İptal
              </button>
              <button
                type="button"
                onClick={() => handleSave(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-slate-700/90 hover:bg-slate-600 flex items-center gap-1.5 cursor-pointer"
              >
                <Save size={14} />
                Kaydet
              </button>
              <button
                type="button"
                onClick={() => handleSave(true)}
                className="px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                style={{
                  background: `${accent}30`,
                  color: accent,
                  border: `1px solid ${accent}88`,
                }}
              >
                <Zap size={14} />
                Kaydet & Uygula
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
