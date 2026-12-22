import React, { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  BatteryCharging,
  Bot,
  History,
  ListTree,
  Palette,
  ShieldAlert,
  Sliders,
  Zap,
} from "lucide-react";
import {
  AudioBands,
  AutomationConfig,
  AutomationRuntimeStatus,
  ControlsState,
  FanBoostStatus,
  HudConfig,
  LightingConfig,
  PowerLiveStatus,
  PowerProfile,
  PowerProfilesStore,
  rgbToHex,
  Telemetry,
  ThermalAlertConfig,
} from "./types";
import { DashboardTab } from "./components/DashboardTab";
import { LightingTab } from "./components/LightingTab";
import { PowerTab } from "./components/PowerTab";
import { SystemTab } from "./components/SystemTab";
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
            >
              <DashboardTab
                telemetry={telemetry}
                cpuHistory={cpuHistory}
                gpuHistory={gpuHistory}
                lighting={lighting}
                fanBoost={fanBoost}
                powerStore={powerStore}
                powerLive={powerLive}
                hudVisible={hudVisible}
                accent={accent}
                onToggleHud={handleToggleHud}
                onToggleFanBoost={handleToggleFanBoost}
                onApplyProfile={handleApplyProfile}
                onUpdateLighting={updateLighting}
                onNavigateTab={setTab}
              />
            </motion.div>
          )}

          {tab === "lighting" && (
            <motion.div
              key="lighting"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.22 }}
            >
              <LightingTab
                lighting={lighting}
                cpuTemp={telemetry.cpu_temp}
                audioBands={audioBands}
                autoConfig={autoConfig}
                autoStatus={autoStatus}
                hexInput={hexInput}
                accent={accent}
                onHexInputChange={setHexInput}
                onUpdateLighting={updateLighting}
                onUpdateAutoConfig={updateAutoConfig}
              />
            </motion.div>
          )}

          {tab === "power" && (
            <motion.div
              key="power"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.22 }}
            >
              <PowerTab
                telemetry={telemetry}
                controls={controls}
                powerStore={powerStore}
                powerLive={powerLive}
                accent={accent}
                onApplyProfile={handleApplyProfile}
                onSaveProfile={handleSaveProfile}
                onDeleteProfile={handleDeleteProfile}
                onUpdateChargeMode={updateChargeMode}
                onUpdateControl={updateControl}
              />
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
            >
              <SystemTab
                controls={controls}
                thermalConfig={thermalConfig}
                accent={accent}
                onUpdateThermalConfig={updateThermalConfig}
                onTestThermalNotification={triggerTestNotification}
                onUpdateControl={updateControl}
              />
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
