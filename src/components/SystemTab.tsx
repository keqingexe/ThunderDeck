import React from "react";
import { ControlsState, ThermalAlertConfig } from "../types";
import { SpringToggle } from "./SpringToggle";
import { ThermalAlertsPanel } from "./ThermalAlertsPanel";

export interface SystemTabProps {
  controls: ControlsState;
  thermalConfig: ThermalAlertConfig;
  accent: string;
  onUpdateThermalConfig: (cfg: ThermalAlertConfig) => void;
  onTestThermalNotification: () => void;
  onUpdateControl: (key: string, value: string, label: string) => void;
}

export const SystemTab: React.FC<SystemTabProps> = ({
  controls,
  thermalConfig,
  accent,
  onUpdateThermalConfig,
  onTestThermalNotification,
  onUpdateControl,
}) => (
  <div className="space-y-5">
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
      onChange={onUpdateThermalConfig}
      onTest={onTestThermalNotification}
    />

    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <SpringToggle
        label="Fn Kilidi (Fn Lock)"
        desc="F1-F12 tuşlarını doğrudan medya kısayolu yap"
        checked={controls.fn_lock}
        accent={accent}
        onChange={(v) => onUpdateControl("fn_lock", v ? "1" : "0", "Fn Lock")}
      />
      <SpringToggle
        label="Windows / Super Tuşu"
        desc="Oyunlarda yanlışlıkla basmamak için kapatabilirsin"
        checked={controls.super_key_enable}
        accent={accent}
        onChange={(v) =>
          onUpdateControl("super_key_enable", v ? "1" : "0", "Super Tuşu")
        }
      />
      <SpringToggle
        label="Touchpad Kısayolu"
        desc="Touchpad açma/kapama kısayolunu etkinleştir"
        checked={controls.touchpad_toggle_enable}
        accent={accent}
        onChange={(v) =>
          onUpdateControl(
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
          onUpdateControl(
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
          onUpdateControl(
            "rainbow_animation",
            v ? "1" : "0",
            "Donanım Gökkuşağı"
          )
        }
      />
    </div>
  </div>
);
