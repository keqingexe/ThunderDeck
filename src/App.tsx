import React, { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  BatteryCharging,
  Bot,
  Flame,
  Gauge,
  History,
  Keyboard,
  Layers,
  ListTree,
  Music,
  Palette,
  ShieldAlert,
  Sliders,
  Sparkles,
  Sun,
  Wind,
  Zap,
} from "lucide-react";
import {
  AudioBands,
  AutomationConfig,
  AutomationRuntimeStatus,
  COLOR_PRESETS,
  ControlsState,
  FanBoostStatus,
  hexToRgb,
  HudConfig,
  LightingConfig,
  PowerLiveStatus,
  PowerProfile,
  PowerProfilesStore,
  RgbEffect,
  rgbToHex,
  Telemetry,
  ThermalAlertConfig,
} from "./types";
import { FanTurbine } from "./components/FanTurbine";
import { RadialGauge } from "./components/RadialGauge";
import { KeyboardPreview } from "./components/KeyboardPreview";
import { PowerProfilesPanel } from "./components/PowerProfilesPanel";
import { ThermalAlertsPanel } from "./components/ThermalAlertsPanel";
import { AutomationTab } from "./components/AutomationTab";
import { ProcessMonitorTab } from "./components/ProcessMonitorTab";
import { HistoryTab } from "./components/HistoryTab";
import { HudOverlay } from "./components/HudOverlay";

type TabId =
  | "dashboard"
  | "lighting"
  | "power"
  | "automation"
  | "processes"
  | "history"
  | "system";

const DEFAULT_TELEMETRY: Telemetry = {
  cpu_model: "Intel Core i7-14700HX",
  cpu_temp: 52,
  cpu_usage: 14,
  cpu_freq_mhz: 3200,
  ram_used_mb: 6400,
  ram_total_mb: 16384,
  gpu_name: "NVIDIA GeForce RTX 5060 Laptop GPU",
  gpu_temp: 46,
  gpu_usage: 8,
  gpu_power_w: 15,
  gpu_vram_used_mb: 1200,
  gpu_vram_total_mb: 8151,
  gpu_clock_mhz: 1800,
  gpu_mem_clock_mhz: 8000,
  gpu_pstate: "P8",
  gpu_power_min_w: 5,
  gpu_power_max_w: 115,
  prime_run_available: true,
  fan1_rpm: 2200,
  fan1_pwm_pct: 34,
  fan2_rpm: 2200,
  fan2_pwm_pct: 34,
  battery_percent: 100,
  battery_status: "Full",
  battery_health_pct: 100,
  battery_power_w: 0,
  battery_time_remaining_min: null,
  charge_type: "Standard",
  charge_types_available: ["Trickle", "Standard", "Long_Life"],
  net_rx_kbps: 0,
  net_tx_kbps: 0,
  driver_loaded: true,
  has_write_permission: true,
};

const DEFAULT_LIGHTING: LightingConfig = {
  kbd_r: 66,
  kbd_g: 245,
  kbd_b: 227,
  kbd_brightness: 4,
  kbd_effect: "static",
  kbd_speed: 5,
  kbd_secondary_r: 168,
  kbd_secondary_g: 85,
  kbd_secondary_b: 247,
  status_r: 66,
  status_g: 245,
  status_b: 227,
  status_brightness: 200,
  status_available: true,
};

const DEFAULT_CONTROLS: ControlsState = {
  fn_lock: false,
  super_key_enable: true,
  touchpad_toggle_enable: true,
  rainbow_animation: true,
  breathing_in_suspend: true,
  ac_auto_boot: false,
  usb_powershare_high: false,
  usb_c_power_priority: "charging",
  ctgp_offset: 0,
};

const EFFECTS: { id: RgbEffect; label: string; desc: string }[] = [
  { id: "static", label: "Sabit Renk", desc: "Seçili rengi sabit tutar" },
  { id: "breathing", label: "Nefes Alma", desc: "Yumuşak sinüs parlaklık dalgası" },
  { id: "rainbow", label: "Gökkuşağı", desc: "Akıcı 360° spektrum döngüsü" },
  { id: "cyber_pulse", label: "Cyber Pulse", desc: "İki neon renk arası nabız" },
  { id: "temp_reactive", label: "Termal Tepki", desc: "CPU ısısına göre renk değişimi" },
  { id: "ambilight", label: "Ekran Ambilight", desc: "Ekrandaki ortalama renge uyum" },
  { id: "audio_reactive", label: "Müzik Bas Pro", desc: "Sub-bass + Kick + Beat-Drop flaş" },
];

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

const DEFAULT_AUTOMATION: AutomationConfig = {
  notif_flash_enabled: true,
  notif_flash_r: 66,
  notif_flash_g: 245,
  notif_flash_b: 227,
  low_battery_rgb_enabled: true,
  low_battery_threshold: 20,
  idle_off_enabled: false,
  idle_timeout_secs: 300,
  game_mode_enabled: true,
  auto_hud_on_game: true,
  game_processes: ["blender"],
  game_profile_id: "turbo",
  normal_profile_id: "balanced",
  game_rgb_r: 255,
  game_rgb_g: 34,
  game_rgb_b: 64,
  game_rgb_effect: "static",
  drop_flash_r: 255,
  drop_flash_g: 210,
  drop_flash_b: 60,
  music_bass_club_mode: false,
};

const DEFAULT_THERMAL: ThermalAlertConfig = {
  enabled: true,
  cpu_threshold: 90,
  gpu_threshold: 88,
  cooldown_secs: 60,
};

const DEFAULT_POWER_STORE: PowerProfilesStore = {
  active_profile_id: "balanced",
  profiles: [],
};

const SpringToggle: React.FC<{
  label: string;
  desc: string;
  checked: boolean;
  accent: string;
  onChange: (val: boolean) => void;
}> = ({ label, desc, checked, accent, onChange }) => (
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

export default function App() {
  if (
    typeof window !== "undefined" &&
    window.location.search.includes("mode=hud")
  ) {
    return <HudOverlay />;
  }

  const [tab, setTab] = useState<TabId>("dashboard");
  const [telemetry, setTelemetry] = useState<Telemetry>(DEFAULT_TELEMETRY);
  const [lighting, setLighting] = useState<LightingConfig>(DEFAULT_LIGHTING);
  const [controls, setControls] = useState<ControlsState>(DEFAULT_CONTROLS);
  const [cpuHistory, setCpuHistory] = useState<number[]>([52, 53, 52, 54, 52]);
  const [gpuHistory, setGpuHistory] = useState<number[]>([46, 46, 47, 46, 46]);
  const [hexInput, setHexInput] = useState("#42f5e3");
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);
  const [audioBands, setAudioBands] = useState<AudioBands>({
    bass: 0,
    punch: 0,
    drop_flash: 0,
    beat_hue: 175,
  });
  const [thermalConfig, setThermalConfig] =
    useState<ThermalAlertConfig>(DEFAULT_THERMAL);
  const [powerStore, setPowerStore] =
    useState<PowerProfilesStore>(DEFAULT_POWER_STORE);
  const [powerLive, setPowerLive] = useState<PowerLiveStatus | null>(null);
  const [autoConfig, setAutoConfig] =
    useState<AutomationConfig>(DEFAULT_AUTOMATION);
  const [autoStatus, setAutoStatus] =
    useState<AutomationRuntimeStatus | null>(null);
  const [hudVisible, setHudVisible] = useState(false);
  const [hudConfig, setHudConfig] = useState<HudConfig>(DEFAULT_HUD_CONFIG);
  const [fanBoost, setFanBoost] = useState<FanBoostStatus>({
    available: false,
    writable: false,
    enabled: false,
    mode_byte: 0,
  });

  const accent = rgbToHex(lighting.kbd_r, lighting.kbd_g, lighting.kbd_b);

  const showToast = useCallback((msg: string, err = false) => {
    setToast({ msg, err });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Initial load
  useEffect(() => {
    invoke<LightingConfig>("get_lighting")
      .then((cfg) => {
        setLighting(cfg);
        setHexInput(rgbToHex(cfg.kbd_r, cfg.kbd_g, cfg.kbd_b));
      })
      .catch(() => {});

    invoke<ControlsState>("get_controls")
      .then(setControls)
      .catch(() => {});

    invoke<ThermalAlertConfig>("get_thermal_config")
      .then(setThermalConfig)
      .catch(() => {});

    invoke<PowerProfilesStore>("get_power_profiles")
      .then(setPowerStore)
      .catch(() => {});

    invoke<PowerLiveStatus>("get_power_live_status")
      .then(setPowerLive)
      .catch(() => {});

    invoke<AutomationConfig>("get_automation_config")
      .then(setAutoConfig)
      .catch(() => {});

    invoke<boolean>("get_hud_visible")
      .then(setHudVisible)
      .catch(() => {});

    invoke<HudConfig>("get_hud_config")
      .then(setHudConfig)
      .catch(() => {});

    invoke<FanBoostStatus>("get_fan_boost_status")
      .then(setFanBoost)
      .catch(() => {});
  }, []);

  // Poll automation runtime status (active game, ambilight RGB, idle timer)
  useEffect(() => {
    const fetchAuto = () => {
      invoke<AutomationRuntimeStatus>("get_automation_status")
        .then(setAutoStatus)
        .catch(() => {});
    };
    fetchAuto();
    const id = setInterval(fetchAuto, 1000);
    return () => clearInterval(id);
  }, []);

  // Poll live PipeWire Sub-Bass + Kick Punch levels only when audio_reactive is active
  useEffect(() => {
    if (lighting.kbd_effect !== "audio_reactive") {
      setAudioBands({ bass: 0, punch: 0, drop_flash: 0, beat_hue: 175 });
      return;
    }
    const id = setInterval(() => {
      invoke<AudioBands>("get_audio_bands")
        .then(setAudioBands)
        .catch(() => {});
    }, 45);
    return () => clearInterval(id);
  }, [lighting.kbd_effect]);

  // Poll telemetry every 1.2s
  useEffect(() => {
    const fetchTelemetry = () => {
      invoke<Telemetry>("get_telemetry")
        .then((t) => {
          setTelemetry(t);
          setCpuHistory((prev) => [...prev.slice(-23), t.cpu_temp]);
          setGpuHistory((prev) => [...prev.slice(-23), t.gpu_temp]);
        })
        .catch(() => {});
    };
    fetchTelemetry();
    const id = setInterval(fetchTelemetry, 1200);
    return () => clearInterval(id);
  }, []);

  const updateLighting = async (patch: Partial<LightingConfig>) => {
    const next = { ...lighting, ...patch };
    setLighting(next);
    setHexInput(rgbToHex(next.kbd_r, next.kbd_g, next.kbd_b));
    try {
      await invoke("set_lighting", { config: next });
    } catch (e) {
      showToast(String(e), true);
    }
  };

  const updateControl = async (key: string, value: string, label?: string) => {
    try {
      const updated = await invoke<ControlsState>("set_control", { key, value });
      setControls(updated);
      if (label) showToast(`${label} güncellendi`);
    } catch (e) {
      showToast(String(e), true);
    }
  };

  const updateChargeMode = async (mode: string) => {
    try {
      await invoke("set_charge_type", { mode });
      setTelemetry((t) => ({ ...t, charge_type: mode }));
      showToast(`Pil modu: ${mode}`);
    } catch (e) {
      showToast(String(e), true);
    }
  };

  const updateThermalConfig = async (next: ThermalAlertConfig) => {
    setThermalConfig(next);
    try {
      await invoke("set_thermal_config", { config: next });
    } catch (e) {
      showToast(String(e), true);
    }
  };

  const triggerTestNotification = async () => {
    try {
      await invoke("test_thermal_notification");
      showToast("Masaüstü test bildirimi gönderildi!");
    } catch (e) {
      showToast(String(e), true);
    }
  };

  const refreshPowerLive = () => {
    invoke<PowerLiveStatus>("get_power_live_status")
      .then(setPowerLive)
      .catch(() => {});
    invoke<ControlsState>("get_controls")
      .then(setControls)
      .catch(() => {});
    invoke<LightingConfig>("get_lighting")
      .then((cfg) => {
        setLighting(cfg);
        setHexInput(rgbToHex(cfg.kbd_r, cfg.kbd_g, cfg.kbd_b));
      })
      .catch(() => {});
  };

  const handleApplyProfile = async (id: string) => {
    try {
      const updated = await invoke<PowerProfilesStore>("apply_power_profile", {
        id,
      });
      setPowerStore(updated);
      refreshPowerLive();
      const name = updated.profiles.find((p) => p.id === id)?.name || id;
      showToast(`Güç profili uygulandı: ${name}`);
    } catch (e) {
      showToast(String(e), true);
    }
  };

  const handleSaveProfile = async (
    profile: PowerProfile,
    applyAfter: boolean
  ) => {
    try {
      const updated = await invoke<PowerProfilesStore>("save_power_profile", {
        profile,
      });
      setPowerStore(updated);
      if (applyAfter) {
        await handleApplyProfile(profile.id);
      } else {
        showToast(`Profil kaydedildi: ${profile.name}`);
      }
    } catch (e) {
      showToast(String(e), true);
    }
  };

  const handleDeleteProfile = async (id: string) => {
    try {
      const updated = await invoke<PowerProfilesStore>("delete_power_profile", {
        id,
      });
      setPowerStore(updated);
      showToast("Özel profil silindi");
    } catch (e) {
      showToast(String(e), true);
    }
  };

  const updateAutoConfig = async (next: AutomationConfig) => {
    setAutoConfig(next);
    try {
      await invoke("set_automation_config", { config: next });
    } catch (e) {
      showToast(String(e), true);
    }
  };

  const triggerTestFlash = async () => {
    try {
      await invoke("test_notification_flash");
      showToast("Bildirim flaşı tetiklendi!");
    } catch (e) {
      showToast(String(e), true);
    }
  };

  const handleToggleHud = async () => {
    try {
      const visible = await invoke<boolean>("toggle_hud_overlay", {
        show: null,
      });
      setHudVisible(visible);
      showToast(visible ? "Oyun HUD açıldı" : "Oyun HUD kapatıldı");
    } catch (e) {
      showToast(String(e), true);
    }
  };

  const updateHudConfig = async (next: HudConfig) => {
    setHudConfig(next);
    try {
      await invoke("set_hud_config", { config: next });
    } catch (e) {
      showToast(String(e), true);
    }
  };

  const handleToggleFanBoost = async () => {
    const target = !fanBoost.enabled;
    try {
      const updated = await invoke<FanBoostStatus>("set_fan_boost", {
        enabled: target,
      });
      setFanBoost(updated);
      showToast(
        updated.enabled
          ? "🚀 Fan Boost AKTİF! (~5000 RPM Maksimum Soğutma)"
          : "Fan Boost kapatıldı — Otomatik EC moduna dönüldü"
      );
    } catch (e) {
      showToast(String(e), true);
    }
  };

  const navItems: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: "dashboard", label: "Genel Bakış", icon: <Activity size={18} /> },
    { id: "lighting", label: "RGB & Işık", icon: <Palette size={18} /> },
    { id: "power", label: "Güç & Pil", icon: <BatteryCharging size={18} /> },
    { id: "automation", label: "Otomasyon & HUD", icon: <Bot size={18} /> },
    { id: "processes", label: "Süreçler & RAM", icon: <ListTree size={18} /> },
    { id: "history", label: "Kayıt Geçmişi", icon: <History size={18} /> },
    { id: "system", label: "Sistem", icon: <Sliders size={18} /> },
  ];

  return (
    <div
      className="h-screen w-screen flex bg-[#06090f] cyber-grid text-slate-100 relative overflow-hidden"
      style={{ ["--accent-color" as string]: accent }}
    >
      {/* Dynamic Ambient Neon Glow */}
      <motion.div
        animate={{ opacity: [0.14, 0.24, 0.14], scale: [1, 1.08, 1] }}
        transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
        className="pointer-events-none fixed -top-40 -right-40 w-[520px] h-[520px] rounded-full blur-[130px]"
        style={{ background: accent }}
      />
      <motion.div
        animate={{ opacity: [0.08, 0.16, 0.08], scale: [1.05, 0.96, 1.05] }}
        transition={{ duration: 9, repeat: Infinity, ease: "easeInOut" }}
        className="pointer-events-none fixed -bottom-48 -left-32 w-[480px] h-[480px] rounded-full blur-[130px] bg-purple-600"
      />

      {/* Sidebar */}
      <aside className="w-60 shrink-0 border-r border-slate-800/70 bg-[#070b13]/85 backdrop-blur-xl flex flex-col justify-between p-4 z-10">
        <div>
          <div className="flex items-center gap-3 px-2 py-3 mb-6">
            <motion.div
              whileHover={{ rotate: 180 }}
              transition={{ type: "spring", stiffness: 260, damping: 16 }}
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{
                background: `linear-gradient(135deg, ${accent}33, rgba(168,85,247,0.25))`,
                border: `1px solid ${accent}66`,
                boxShadow: `0 0 20px ${accent}33`,
              }}
            >
              <Zap size={20} style={{ color: accent }} />
            </motion.div>
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-wide text-white">
                THUNDEROBOT
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                Control Center • Linux
              </div>
            </div>
          </div>

          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`w-full relative flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? "text-white"
                      : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/40"
                  }`}
                >
                  {active && (
                    <motion.div
                      layoutId="activeNavPill"
                      transition={{ type: "spring", stiffness: 380, damping: 30 }}
                      className="absolute inset-0 rounded-xl"
                      style={{
                        background: `linear-gradient(90deg, ${accent}24, rgba(15,23,42,0.5))`,
                        border: `1px solid ${accent}55`,
                        boxShadow: `0 0 18px ${accent}22`,
                      }}
                    />
                  )}
                  <span className="relative z-10" style={{ color: active ? accent : undefined }}>
                    {item.icon}
                  </span>
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Driver Status Card */}
        <div className="glass-card rounded-xl p-3.5 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Uniwill Driver</span>
            <span className="flex items-center gap-1.5 font-semibold text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              {telemetry.driver_loaded ? "Aktif" : "Yok"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Yazma İzni</span>
            <span
              className={`font-semibold ${
                telemetry.has_write_permission ? "text-cyan-300" : "text-amber-400"
              }`}
            >
              {telemetry.has_write_permission ? "Root'suz OK" : "udev Gerekli"}
            </span>
          </div>
          <div className="text-[10px] text-slate-500 pt-1 border-t border-slate-800/80">
            THUNDEROBOT RS • CachyOS
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto p-6 z-10">
        {!telemetry.has_write_permission && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-5 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3">
              <ShieldAlert className="text-amber-400 shrink-0" size={20} />
              <div className="text-xs text-amber-100">
                <strong>Şifresiz kontrol için tek seferlik izin gerekli:</strong>{" "}
                Terminalde{" "}
                <code className="bg-black/40 px-1.5 py-0.5 rounded text-amber-300">
                  sudo ./install-udev.sh
                </code>{" "}
                çalıştır.
              </div>
            </div>
          </motion.div>
        )}

        <AnimatePresence mode="wait">
          {tab === "dashboard" && (
            <motion.div
              key="dashboard"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.22 }}
              className="space-y-5"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-white">
                    Sistem Telemetrisi
                  </h1>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Canlı Uniwill EC sensörleri, fan hızları ve NVIDIA GPU verileri
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleToggleHud}
                    className="glass-card px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    style={{
                      borderColor: hudVisible ? `${accent}88` : undefined,
                      color: hudVisible ? accent : "#cbd5e1",
                    }}
                  >
                    <Layers size={14} />
                    {hudVisible ? "HUD Açık" : "Oyun HUD"}
                  </button>
                  <div className="flex items-center gap-2 glass-card px-3.5 py-2 rounded-xl text-xs">
                    <BatteryCharging size={15} style={{ color: accent }} />
                    <span className="font-semibold text-white">
                      {telemetry.battery_percent}%
                    </span>
                    {telemetry.battery_power_w > 0.2 && (
                      <span className="text-cyan-300 font-mono">
                        {telemetry.battery_power_w.toFixed(1)}W
                      </span>
                    )}
                    {telemetry.battery_time_remaining_min !== null && (
                      <span className="text-slate-400">
                        • {Math.floor(telemetry.battery_time_remaining_min / 60)}s{" "}
                        {telemetry.battery_time_remaining_min % 60}dk
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* CPU & GPU Gauges */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <RadialGauge
                  title="İşlemci (CPU)"
                  subtitle={telemetry.cpu_model}
                  temp={telemetry.cpu_temp}
                  usage={telemetry.cpu_usage}
                  extraLabel={`${telemetry.cpu_freq_mhz} MHz`}
                  history={cpuHistory}
                  accent={accent}
                />
                <RadialGauge
                  title="Ekran Kartı (GPU)"
                  subtitle={telemetry.gpu_name}
                  temp={telemetry.gpu_temp}
                  usage={telemetry.gpu_usage}
                  extraLabel={`${telemetry.gpu_power_w.toFixed(1)} W`}
                  history={gpuHistory}
                  accent="#a855f7"
                />
              </div>

              {/* NVIDIA GPU Extended Telemetry & RAM Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="glass-card rounded-2xl p-3.5 text-xs">
                  <div className="text-slate-400">NVIDIA Saat / Bellek</div>
                  <div className="font-mono font-bold text-purple-300 text-sm mt-0.5">
                    {telemetry.gpu_clock_mhz} / {telemetry.gpu_mem_clock_mhz} MHz
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    P-State: {telemetry.gpu_pstate} • Max {telemetry.gpu_power_max_w.toFixed(0)}W
                  </div>
                </div>
                <div className="glass-card rounded-2xl p-3.5 text-xs">
                  <div className="text-slate-400">GPU VRAM Kullanımı</div>
                  <div className="font-mono font-bold text-pink-300 text-sm mt-0.5">
                    {(telemetry.gpu_vram_used_mb / 1024).toFixed(2)} /{" "}
                    {(telemetry.gpu_vram_total_mb / 1024).toFixed(1)} GB
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Hibrit GPU: {telemetry.prime_run_available ? "prime-run Hazır" : "Standart"}
                  </div>
                </div>
                <div className="glass-card rounded-2xl p-3.5 text-xs">
                  <div className="text-slate-400">Sistem RAM</div>
                  <div className="font-mono font-bold text-sky-300 text-sm mt-0.5">
                    {(telemetry.ram_used_mb / 1024).toFixed(1)} /{" "}
                    {(telemetry.ram_total_mb / 1024).toFixed(1)} GB
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Ağ: ↓{telemetry.net_rx_kbps.toFixed(0)} / ↑{telemetry.net_tx_kbps.toFixed(0)} KB/s
                  </div>
                </div>
                <div className="glass-card rounded-2xl p-3.5 text-xs">
                  <div className="text-slate-400">Pil Gücü & Tahmin</div>
                  <div className="font-mono font-bold text-emerald-300 text-sm mt-0.5">
                    {telemetry.battery_power_w > 0.1
                      ? `${telemetry.battery_power_w.toFixed(1)} W`
                      : telemetry.battery_status}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {telemetry.battery_time_remaining_min !== null
                      ? `Kalan: ${Math.floor(telemetry.battery_time_remaining_min / 60)} sa ${
                          telemetry.battery_time_remaining_min % 60
                        } dk`
                      : `Mod: ${telemetry.charge_type}`}
                  </div>
                </div>
              </div>

              {/* Dual Spinning Fan Turbines */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <FanTurbine
                  label="Ana Fan (CPU)"
                  rpm={telemetry.fan1_rpm}
                  pwmPct={telemetry.fan1_pwm_pct}
                  accent={fanBoost.enabled ? "#ef4444" : accent}
                />
                <FanTurbine
                  label="İkincil Fan (GPU)"
                  rpm={telemetry.fan2_rpm}
                  pwmPct={telemetry.fan2_pwm_pct}
                  accent={fanBoost.enabled ? "#f97316" : "#a855f7"}
                />
              </div>

              {/* Hardware Fan Boost Card (EC 0x0751 = 0x40 via acpi_call) */}
              <div
                className="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 border transition-colors"
                style={{
                  borderColor: fanBoost.enabled
                    ? "rgba(239, 68, 68, 0.55)"
                    : undefined,
                  boxShadow: fanBoost.enabled
                    ? "0 0 24px rgba(239, 68, 68, 0.18)"
                    : undefined,
                }}
              >
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center"
                    style={{
                      background: fanBoost.enabled
                        ? "rgba(239, 68, 68, 0.2)"
                        : `${accent}18`,
                      border: `1px solid ${
                        fanBoost.enabled
                          ? "rgba(239, 68, 68, 0.5)"
                          : `${accent}44`
                      }`,
                    }}
                  >
                    <Wind
                      size={20}
                      className={fanBoost.enabled ? "text-red-400 animate-spin" : ""}
                      style={{ color: fanBoost.enabled ? undefined : accent }}
                    />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white flex items-center gap-2">
                      Donanım Fan Boost (%100 Turbo)
                      {fanBoost.enabled && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/40 font-semibold">
                          MAKSİMUM RPM
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400">
                      {fanBoost.writable
                        ? "Doğrudan Uniwill EC (0x0751) üzerinden çift fanı ~5000 RPM'e çıkarır"
                        : "acpi_call izni gerekli: sudo ./install-udev.sh çalıştır"}
                    </div>
                  </div>
                </div>
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  onClick={handleToggleFanBoost}
                  className="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors"
                  style={{
                    background: fanBoost.enabled
                      ? "rgba(239, 68, 68, 0.25)"
                      : `${accent}22`,
                    color: fanBoost.enabled ? "#fca5a5" : accent,
                    border: `1px solid ${
                      fanBoost.enabled
                        ? "rgba(239, 68, 68, 0.65)"
                        : `${accent}66`
                    }`,
                  }}
                >
                  {fanBoost.enabled ? "Fan Boost Kapat (Auto)" : "🚀 Fan Boost Aç"}
                </motion.button>
              </div>

              {/* Quick Power Profile Strip */}
              {powerStore.profiles.length > 0 && (
                <div className="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Gauge size={18} style={{ color: accent }} />
                    <div>
                      <div className="text-sm font-semibold text-white">
                        Hızlı Güç Profili
                      </div>
                      <div className="text-xs text-slate-400">
                        {powerLive
                          ? `PL1 ${powerLive.pl1_watts}W / PL2 ${powerLive.pl2_watts}W • ${powerLive.governor}`
                          : "Tek tıkla özel güç profilleri arası geçiş"}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {powerStore.profiles.slice(0, 4).map((p) => {
                      const active = powerStore.active_profile_id === p.id;
                      return (
                        <button
                          key={p.id}
                          onClick={() => handleApplyProfile(p.id)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all"
                          style={{
                            background: active
                              ? `${accent}26`
                              : "rgba(30,41,59,0.7)",
                            color: active ? accent : "#cbd5e1",
                            border: `1px solid ${
                              active ? `${accent}77` : "rgba(148,163,184,0.16)"
                            }`,
                          }}
                        >
                          {p.name}
                        </button>
                      );
                    })}
                    <button
                      onClick={() => setTab("power")}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white bg-slate-800/80 cursor-pointer"
                    >
                      Tümünü Yönet →
                    </button>
                  </div>
                </div>
              )}

              {/* Quick RGB Bar */}
              <div className="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <Keyboard size={18} style={{ color: accent }} />
                  <div>
                    <div className="text-sm font-semibold text-white">
                      Hızlı Klavye RGB
                    </div>
                    <div className="text-xs text-slate-400">
                      Aktif efekt: <span className="text-slate-200">{lighting.kbd_effect}</span> • Parlaklık {lighting.kbd_brightness}/4
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {COLOR_PRESETS.slice(0, 6).map((p) => (
                    <motion.button
                      key={p.hex}
                      whileHover={{ scale: 1.2 }}
                      whileTap={{ scale: 0.9 }}
                      onClick={() =>
                        updateLighting({
                          kbd_r: p.r,
                          kbd_g: p.g,
                          kbd_b: p.b,
                          kbd_brightness: lighting.kbd_brightness || 4,
                        })
                      }
                      title={p.name}
                      className="w-7 h-7 rounded-full cursor-pointer border-2 border-slate-900"
                      style={{
                        background: p.hex,
                        boxShadow:
                          accent.toLowerCase() === p.hex
                            ? `0 0 14px ${p.hex}`
                            : "none",
                      }}
                    />
                  ))}
                  <button
                    onClick={() => setTab("lighting")}
                    className="ml-2 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    style={{
                      background: `${accent}22`,
                      color: accent,
                      border: `1px solid ${accent}44`,
                    }}
                  >
                    Efektler →
                  </button>
                </div>
              </div>
            </motion.div>
          )}

          {tab === "lighting" && (
            <motion.div
              key="lighting"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.22 }}
              className="space-y-5"
            >
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-white">
                  RGB & Aydınlatma Stüdyosu
                </h1>
                <p className="text-xs text-slate-400 mt-0.5">
                  Rust efekt motoru ile canlı klavye animasyonları ve renk kontrolü
                </p>
              </div>

              <KeyboardPreview
                config={lighting}
                cpuTemp={telemetry.cpu_temp}
                audioBands={audioBands}
                ambilightRgb={autoStatus?.ambilight_rgb}
                clubMode={autoConfig.music_bass_club_mode}
              />

              {/* Live PipeWire Music Bass Pro Visualizer + Quick Controls */}
              {lighting.kbd_effect === "audio_reactive" && (
                <div className="glass-card rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <Music size={18} style={{ color: accent }} />
                      <div>
                        <div className="text-xs font-bold text-white">
                          PipeWire Müzik Bas Pro (Sub-Bass + Kick + Beat-Drop)
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Bas: {Math.round(audioBands.bass * 100)}% • Vuruş:{" "}
                          {Math.round(audioBands.punch * 100)}% • Drop:{" "}
                          {Math.round(audioBands.drop_flash * 100)}%
                        </div>
                      </div>
                    </div>
                    <div className="flex items-end gap-1 h-9">
                      {Array.from({ length: 16 }).map((_, i) => {
                        const curve = Math.sin(((i + 1) / 17) * Math.PI);
                        const energy =
                          audioBands.bass * 0.65 + audioBands.punch * 0.45;
                        const h = Math.max(
                          14,
                          Math.min(100, energy * 130 * (0.5 + curve * 0.7))
                        );
                        const isDrop = audioBands.drop_flash > 0.25;
                        const dropHex = rgbToHex(
                          autoConfig.drop_flash_r,
                          autoConfig.drop_flash_g,
                          autoConfig.drop_flash_b
                        );
                        return (
                          <div
                            key={i}
                            className="w-1.5 rounded-full transition-all duration-75"
                            style={{
                              height: `${h}%`,
                              background: isDrop
                                ? dropHex
                                : `linear-gradient(to top, ${accent}, ${rgbToHex(
                                    lighting.kbd_secondary_r,
                                    lighting.kbd_secondary_g,
                                    lighting.kbd_secondary_b
                                  )})`,
                            }}
                          />
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        updateAutoConfig({
                          ...autoConfig,
                          music_bass_club_mode: !autoConfig.music_bass_club_mode,
                        })
                      }
                      className="px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition-colors"
                      style={{
                        background: autoConfig.music_bass_club_mode
                          ? `${accent}26`
                          : "rgba(30,41,59,0.7)",
                        color: autoConfig.music_bass_club_mode
                          ? accent
                          : "#cbd5e1",
                        border: `1px solid ${
                          autoConfig.music_bass_club_mode
                            ? `${accent}77`
                            : "rgba(148,163,184,0.16)"
                        }`,
                      }}
                    >
                      {autoConfig.music_bass_club_mode
                        ? "✓ Club Modu (Her Basta Renk Değişir)"
                        : "Club Modu: Kapalı (Çift Renk)"}
                    </button>

                    <div className="flex items-center gap-2">
                      <span className="text-slate-400">Beat-Drop Flaş Rengi:</span>
                      <input
                        type="color"
                        value={rgbToHex(
                          autoConfig.drop_flash_r,
                          autoConfig.drop_flash_g,
                          autoConfig.drop_flash_b
                        )}
                        onChange={(e) => {
                          const rgb = hexToRgb(e.target.value);
                          if (rgb) {
                            updateAutoConfig({
                              ...autoConfig,
                              drop_flash_r: rgb.r,
                              drop_flash_g: rgb.g,
                              drop_flash_b: rgb.b,
                            });
                          }
                        }}
                        className="w-7 h-7 rounded cursor-pointer bg-transparent border-0"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Effect Selector */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {EFFECTS.map((ef) => {
                  const active = lighting.kbd_effect === ef.id;
                  return (
                    <motion.button
                      key={ef.id}
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => updateLighting({ kbd_effect: ef.id })}
                      className="glass-card rounded-xl p-3 text-left cursor-pointer relative overflow-hidden"
                      style={{
                        borderColor: active ? `${accent}aa` : undefined,
                        boxShadow: active ? `0 0 20px ${accent}25` : undefined,
                      }}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <Sparkles
                          size={14}
                          style={{ color: active ? accent : "#64748b" }}
                        />
                        {active && (
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ background: accent }}
                          />
                        )}
                      </div>
                      <div className="text-xs font-bold text-white">
                        {ef.label}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                        {ef.desc}
                      </div>
                    </motion.button>
                  );
                })}
              </div>

              {/* Color + Brightness + Speed Controls */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="glass-card rounded-2xl p-5 space-y-4">
                  <div className="text-sm font-semibold text-white flex items-center gap-2">
                    <Palette size={16} style={{ color: accent }} />
                    Renk Seçimi
                  </div>

                  <div className="flex items-center gap-3">
                    <input
                      type="color"
                      value={accent}
                      onChange={(e) => {
                        const rgb = hexToRgb(e.target.value);
                        if (rgb) {
                          updateLighting({
                            kbd_r: rgb.r,
                            kbd_g: rgb.g,
                            kbd_b: rgb.b,
                          });
                        }
                      }}
                      className="w-12 h-12 rounded-xl cursor-pointer bg-transparent border-0"
                    />
                    <div className="flex-1">
                      <label className="text-[11px] text-slate-400 block mb-1">
                        HEX Kodu
                      </label>
                      <input
                        type="text"
                        value={hexInput}
                        onChange={(e) => {
                          setHexInput(e.target.value);
                          const rgb = hexToRgb(e.target.value);
                          if (rgb) {
                            updateLighting({
                              kbd_r: rgb.r,
                              kbd_g: rgb.g,
                              kbd_b: rgb.b,
                            });
                          }
                        }}
                        className="w-full bg-slate-900/90 border border-slate-700/80 rounded-lg px-3 py-1.5 text-sm font-mono text-white focus:outline-none focus:border-cyan-400"
                      />
                    </div>
                  </div>

                  {(lighting.kbd_effect === "cyber_pulse" ||
                    lighting.kbd_effect === "audio_reactive") && (
                    <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                      <span className="text-xs text-slate-300">
                        {lighting.kbd_effect === "audio_reactive"
                          ? "Bas Vuruş (Drop) Rengi"
                          : "İkinci Nabız Rengi"}
                      </span>
                      <input
                        type="color"
                        value={rgbToHex(
                          lighting.kbd_secondary_r,
                          lighting.kbd_secondary_g,
                          lighting.kbd_secondary_b
                        )}
                        onChange={(e) => {
                          const rgb = hexToRgb(e.target.value);
                          if (rgb) {
                            updateLighting({
                              kbd_secondary_r: rgb.r,
                              kbd_secondary_g: rgb.g,
                              kbd_secondary_b: rgb.b,
                            });
                          }
                        }}
                        className="w-9 h-9 rounded-lg cursor-pointer bg-transparent border-0"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-4 gap-2 pt-1">
                    {COLOR_PRESETS.map((p) => (
                      <motion.button
                        key={p.hex}
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                        onClick={() =>
                          updateLighting({ kbd_r: p.r, kbd_g: p.g, kbd_b: p.b })
                        }
                        className="flex items-center gap-2 px-2.5 py-2 rounded-xl bg-slate-900/70 border border-slate-800 hover:border-slate-600 cursor-pointer"
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0"
                          style={{
                            background: p.hex,
                            boxShadow: `0 0 8px ${p.hex}`,
                          }}
                        />
                        <span className="text-[11px] text-slate-200 truncate">
                          {p.name.split(" ")[1] || p.name}
                        </span>
                      </motion.button>
                    ))}
                  </div>
                </div>

                <div className="glass-card rounded-2xl p-5 space-y-5">
                  <div className="text-sm font-semibold text-white flex items-center gap-2">
                    <Sun size={16} style={{ color: accent }} />
                    Parlaklık & Efekt Hızı
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-2">
                      <span className="text-slate-400">Klavye Parlaklığı</span>
                      <span className="font-bold text-white">
                        {lighting.kbd_brightness === 0
                          ? "Kapalı"
                          : `${lighting.kbd_brightness} / 4`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={4}
                      value={lighting.kbd_brightness}
                      onChange={(e) =>
                        updateLighting({ kbd_brightness: Number(e.target.value) })
                      }
                      className="w-full cyber-slider"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-2">
                      <span className="text-slate-400">
                        {lighting.kbd_effect === "audio_reactive"
                          ? "Bas Hassasiyeti (Gain)"
                          : "Animasyon Hızı"}
                      </span>
                      <span className="font-bold text-white">
                        {lighting.kbd_speed} / 10
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      value={lighting.kbd_speed}
                      onChange={(e) =>
                        updateLighting({ kbd_speed: Number(e.target.value) })
                      }
                      className="w-full cyber-slider"
                    />
                  </div>

                  {lighting.status_available && (
                    <div className="pt-3 border-t border-slate-800/80 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-300">
                          Lightbar / Status LED
                        </span>
                        <input
                          type="color"
                          value={rgbToHex(
                            lighting.status_r,
                            lighting.status_g,
                            lighting.status_b
                          )}
                          onChange={(e) => {
                            const rgb = hexToRgb(e.target.value);
                            if (rgb) {
                              updateLighting({
                                status_r: rgb.r,
                                status_g: rgb.g,
                                status_b: rgb.b,
                              });
                            }
                          }}
                          className="w-8 h-8 rounded cursor-pointer bg-transparent border-0"
                        />
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={200}
                        value={lighting.status_brightness}
                        onChange={(e) =>
                          updateLighting({
                            status_brightness: Number(e.target.value),
                          })
                        }
                        className="w-full cyber-slider"
                      />
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}

          {tab === "power" && (
            <motion.div
              key="power"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.22 }}
              className="space-y-5"
            >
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
                onApply={handleApplyProfile}
                onSave={handleSaveProfile}
                onDelete={handleDeleteProfile}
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
                        onClick={() => updateChargeMode(m.id)}
                        className="rounded-xl p-3.5 text-left border transition-all cursor-pointer"
                        style={{
                          background: active
                            ? `${accent}18`
                            : "rgba(15,23,42,0.6)",
                          borderColor: active
                            ? `${accent}88`
                            : "rgba(148,163,184,0.12)",
                        }}
                      >
                        <div className="text-sm font-bold text-white">
                          {m.title}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {m.desc}
                        </div>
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
                    updateControl("ctgp_offset", e.target.value, "cTGP Offset")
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
                    updateControl("ac_auto_boot", v ? "1" : "0", "AC Auto Boot")
                  }
                />
                <SpringToggle
                  label="USB PowerShare Yüksek"
                  desc="Cihaz kapalıyken yüksek akımlı USB şarjı"
                  checked={controls.usb_powershare_high}
                  accent={accent}
                  onChange={(v) =>
                    updateControl(
                      "usb_powershare_high",
                      v ? "1" : "0",
                      "USB PowerShare"
                    )
                  }
                />
              </div>
            </motion.div>
          )}

          {tab === "automation" && (
            <motion.div
              key="automation"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.22 }}
            >
              <AutomationTab
                config={autoConfig}
                status={autoStatus}
                profiles={powerStore.profiles}
                hudVisible={hudVisible}
                hudConfig={hudConfig}
                accent={accent}
                onChange={updateAutoConfig}
                onHudConfigChange={updateHudConfig}
                onTestFlash={triggerTestFlash}
                onToggleHud={handleToggleHud}
              />
            </motion.div>
          )}

          {tab === "processes" && (
            <motion.div
              key="processes"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.22 }}
            >
              <ProcessMonitorTab
                telemetry={telemetry}
                accent={accent}
                onToast={showToast}
              />
            </motion.div>
          )}

          {tab === "history" && (
            <motion.div
              key="history"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.22 }}
            >
              <HistoryTab accent={accent} onToast={showToast} />
            </motion.div>
          )}

          {tab === "system" && (
            <motion.div
              key="system"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.22 }}
              className="space-y-5"
            >
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-white">
                  Donanım, Termal Uyarılar & Kısayollar
                </h1>
                <p className="text-xs text-slate-400 mt-0.5">
                  Masaüstü sıcaklık bildirimleri ve Uniwill EC donanım kontrolleri
                </p>
              </div>

              <ThermalAlertsPanel
                config={thermalConfig}
                accent={accent}
                onChange={updateThermalConfig}
                onTest={triggerTestNotification}
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <SpringToggle
                  label="Fn Kilidi (Fn Lock)"
                  desc="F1-F12 tuşlarını doğrudan medya kısayolu yap"
                  checked={controls.fn_lock}
                  accent={accent}
                  onChange={(v) =>
                    updateControl("fn_lock", v ? "1" : "0", "Fn Lock")
                  }
                />
                <SpringToggle
                  label="Windows / Super Tuşu"
                  desc="Oyunlarda yanlışlıkla basmamak için kapatabilirsin"
                  checked={controls.super_key_enable}
                  accent={accent}
                  onChange={(v) =>
                    updateControl(
                      "super_key_enable",
                      v ? "1" : "0",
                      "Super Tuşu"
                    )
                  }
                />
                <SpringToggle
                  label="Touchpad Kısayolu"
                  desc="Touchpad açma/kapama kısayolunu etkinleştir"
                  checked={controls.touchpad_toggle_enable}
                  accent={accent}
                  onChange={(v) =>
                    updateControl(
                      "touchpad_toggle_enable",
                      v ? "1" : "0",
                      "Touchpad Kısayolu"
                    )
                  }
                />
                <SpringToggle
                  label="Uykuda Nefes Alma Efekti"
                  desc="Suspend modunda durum ışığı nefes alsın"
                  checked={controls.breathing_in_suspend}
                  accent={accent}
                  onChange={(v) =>
                    updateControl(
                      "breathing_in_suspend",
                      v ? "1" : "0",
                      "Uykuda Nefes Alma"
                    )
                  }
                />
                <SpringToggle
                  label="Donanım Gökkuşağı Animasyonu"
                  desc="EC dahili gökkuşağı bayrağını aç/kapat"
                  checked={controls.rainbow_animation}
                  accent={accent}
                  onChange={(v) =>
                    updateControl(
                      "rainbow_animation",
                      v ? "1" : "0",
                      "Donanım Gökkuşağı"
                    )
                  }
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.95 }}
            className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl text-xs font-semibold shadow-2xl border backdrop-blur-xl ${
              toast.err
                ? "bg-red-950/90 border-red-500/50 text-red-200"
                : "bg-slate-900/90 border-cyan-400/50 text-cyan-200"
            }`}
          >
            {toast.msg}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
