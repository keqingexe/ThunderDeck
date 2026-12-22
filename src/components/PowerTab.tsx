import React from "react";
import { motion } from "framer-motion";
import { BatteryCharging, Flame } from "lucide-react";
import {
  ControlsState,
  PowerLiveStatus,
  PowerProfile,
  PowerProfilesStore,
  Telemetry,
} from "../types";
import { PowerProfilesPanel } from "./PowerProfilesPanel";
import { SpringToggle } from "./SpringToggle";

export interface PowerTabProps {
  telemetry: Telemetry;
  controls: ControlsState;
  powerStore: PowerProfilesStore;
  powerLive: PowerLiveStatus | null;
  accent: string;
  onApplyProfile: (id: string) => Promise<void>;
  onSaveProfile: (profile: PowerProfile, applyAfter: boolean) => Promise<void>;
  onDeleteProfile: (id: string) => Promise<void>;
  onUpdateChargeMode: (mode: string) => void;
  onUpdateControl: (key: string, value: string, label: string) => void;
}

export const PowerTab: React.FC<PowerTabProps> = ({
  telemetry,
  controls,
  powerStore,
  powerLive,
  accent,
  onApplyProfile,
  onSaveProfile,
  onDeleteProfile,
  onUpdateChargeMode,
  onUpdateControl,
}) => (
  <div className="space-y-5">
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-white">
        Güç Profilleri, Pil & GPU cTGP
      </h1>
      <p className="text-xs text-slate-400 mt-0.5">
        Ayrıntılı özel TDP/CPU profilleri, pil koruma ve Uniwill güç ayarları
      </p>
    </div>

    <PowerProfilesPanel
      store={powerStore}
      live={powerLive}
      accent={accent}
      onApply={onApplyProfile}
      onSave={onSaveProfile}
      onDelete={onDeleteProfile}
    />

    {/* Battery Overview */}
    <div className="glass-card rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <BatteryCharging size={22} style={{ color: accent }} />
          <div>
            <div className="text-lg font-bold text-white">
              {telemetry.battery_percent}% • {telemetry.battery_status}
            </div>
            <div className="text-xs text-slate-400">
              Pil Sağlığı: %{telemetry.battery_health_pct}
            </div>
          </div>
        </div>
        <span
          className="text-xs font-semibold px-3 py-1 rounded-full"
          style={{
            background: `${accent}22`,
            color: accent,
            border: `1px solid ${accent}44`,
          }}
        >
          Mod: {telemetry.charge_type}
        </span>
      </div>

      <div className="h-3 rounded-full bg-slate-800/90 overflow-hidden">
        <motion.div
          className="h-full rounded-full"
          style={{
            background: `linear-gradient(90deg, ${accent}, #a855f7)`,
            boxShadow: `0 0 12px ${accent}`,
          }}
          animate={{ width: `${telemetry.battery_percent}%` }}
          transition={{ type: "spring", stiffness: 120, damping: 20 }}
        />
      </div>

      <div className="grid grid-cols-3 gap-3 pt-2">
        {[
          {
            id: "Standard",
            title: "Standard",
            desc: "Tam kapasite (%100 şarj)",
          },
          {
            id: "Long_Life",
            title: "Long Life",
            desc: "Pil ömrünü korur (prizde kullanım)",
          },
          {
            id: "Trickle",
            title: "Trickle",
            desc: "Yavaş / koruyucu şarj",
          },
        ].map((m) => {
          const active = telemetry.charge_type === m.id;
          return (
            <motion.button
              key={m.id}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onUpdateChargeMode(m.id)}
              className="rounded-xl p-3.5 text-left border transition-all cursor-pointer"
              style={{
                background: active ? `${accent}18` : "rgba(15,23,42,0.6)",
                borderColor: active ? `${accent}88` : "rgba(148,163,184,0.12)",
              }}
            >
              <div className="text-sm font-bold text-white">{m.title}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">{m.desc}</div>
            </motion.button>
          );
        })}
      </div>
    </div>

    {/* GPU cTGP Offset */}
    <div className="glass-card rounded-2xl p-5 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Flame size={18} className="text-purple-400" />
          <div>
            <div className="text-sm font-semibold text-white">
              NVIDIA GPU cTGP Offset
            </div>
            <div className="text-xs text-slate-400">
              Dinamik GPU güç sınırı ofseti (Watt)
            </div>
          </div>
        </div>
        <span className="text-lg font-bold text-purple-300 tabular-nums">
          +{controls.ctgp_offset} W
        </span>
      </div>
      <input
        type="range"
        min={0}
        max={25}
        value={controls.ctgp_offset}
        onChange={(e) =>
          onUpdateControl("ctgp_offset", e.target.value, "cTGP Offset")
        }
        className="w-full cyber-slider"
      />
    </div>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <SpringToggle
        label="Fişe Takınca Otomatik Açıl (AC Auto Boot)"
        desc="Adaptör bağlandığında cihaz otomatik başlasın"
        checked={controls.ac_auto_boot}
        accent={accent}
        onChange={(v) =>
          onUpdateControl("ac_auto_boot", v ? "1" : "0", "AC Auto Boot")
        }
      />
      <SpringToggle
        label="USB PowerShare Yüksek"
        desc="Cihaz kapalıyken yüksek akımlı USB şarjı"
        checked={controls.usb_powershare_high}
        accent={accent}
        onChange={(v) =>
          onUpdateControl(
            "usb_powershare_high",
            v ? "1" : "0",
            "USB PowerShare"
          )
        }
      />
    </div>
  </div>
);
