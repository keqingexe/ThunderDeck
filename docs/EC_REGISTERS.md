# Thunderobot RS (`ID6`) — `GCUService.exe` EC Register Map

Extracted from `ControlCenter_5.71.51.56_ThunderobotII.exe` -> `AiStoneService/MyControlCenter/GCUService.exe` (.NET metadata).
BIOS: `N.1.17THU10` | EC: `1.17` | Driver: `uniwill-laptop force=1` (`INOU0000:00`)

## RGB Keyboard, Logo & Lightbar

| Constant | Address | Notes |
| :--- | :--- | :--- |
| `ADDR_RGBKB_LEVEL_R` | `0x0769` | Shared with `ADDR_AP_EC_LOGO_R` |
| `ADDR_RGBKB_LEVEL_G` | `0x076A` | Shared with `ADDR_AP_EC_LOGO_G` |
| `ADDR_RGBKB_LEVEL_B` | `0x076B` | Shared with `ADDR_AP_EC_LOGO_B` |
| `ADDR_RGBKB_LEVEL_DEFAULT_R` | `0x076C` | Boot default R |
| `ADDR_RGBKB_LEVEL_DEFAULT_G` | `0x076D` | Boot default G |
| `ADDR_RGBKB_LEVEL_DEFAULT_B` | `0x076E` | Boot default B |
| `ADDR_RGBKB_MUSIC_NO` | `0x076F` | Music effect index |
| `ADDR_TRIGGER_BYTE` | `0x0767` | `EC_RGBKEYBOARD_TRIGGER_BIT = 0x20` |
| `ADDR_TRIGGER_BYTE2` | `0x075D` | Secondary trigger |
| `ADDR_AP_EC_LOGO` | `0x07AB` | Logo control |
| `ADDR_AP_EC_LOGO_CONFIRM` | `0x078C` | Logo commit |
| `ADDR_LIGHTBAR_CONTROL_BYTE` | `0x0748` | Lightbar control |
| `ADDR_REDBAR_CONTROL_BYTE` | `0x0749` | Lightbar R |
| `ADDR_GREENBAR_CONTROL_BYTE` | `0x074A` | Lightbar G |
| `ADDR_BLUEBAR_CONTROL_BYTE` | `0x074B` | Lightbar B |
| `ADDR_AP_OEM_SingleZone` | `0x0D00` | Single-zone RGB effect block |

### Hardware Effect IDs (`EFFECT_*`)

| Name | Value |
| :--- | :--- |
| `EFFECT_STATIC` | `0x01` |
| `EFFECT_BREATHING` | `0x02` |
| `EFFECT_WAVE` | `0x03` |
| `EFFECT_REACTIVE` | `0x04` |
| `EFFECT_RAINBOW` | `0x05` |
| `EFFECT_RIPPLE` | `0x06` |
| `EFFECT_AURORA` | `0x0E` |
| `EFFECT_NEON` | `0x0F` |
| `EFFECT_MUSIC` | `0x22` |
| `EFFECT_COLORFULWAVE` | `0x34` |
| `EFFECT_MANUAL` | `0x40` |

## Fan Control & Custom Fan Tables

| Constant | Address | Notes |
| :--- | :--- | :--- |
| `ADDR_MAFAN_CONTROL_BYTE` | `0x0751` | Fan mode (`0=Normal, 1=Boost, 2=Customize`) |
| `ADDR_EC_MAIN_FAN_L_DUTY_BYTE` | `0x075B` | Fan 1 (CPU) duty |
| `ADDR_EC_MAIN_FAN_R_DUTY_BYTE` | `0x075C` | Fan 2 (GPU) duty |
| `ADDR_EC_MAIN_FAN_RPM_BYTE1/2` | `0x0464` / `0x0465` | Fan 1 RPM |
| `ADDR_EC_SECOND_FAN_RPM_BYTE1/2` | `0x046C` / `0x046B` | Fan 2 RPM |
| `ADDR_TABLE_F1_CPU_TEMP_UP0` | `0x0F00` | Table F1 CPU temp up (16B) |
| `ADDR_TABLE_F1_CPU_TEMP_DOWN0` | `0x0F10` | Table F1 CPU temp down (16B) |
| `ADDR_TABLE_F1_DUTY0` | `0x0F20` | Table F1 fan duty (16B) |
| `ADDR_TABLE_F1_GPU_TEMP_UP0` | `0x0F30` | Table F1 GPU temp up (16B) |
| `ADDR_TABLE_F1_GPU_TEMP_DOWN0` | `0x0F40` | Table F1 GPU temp down (16B) |
| `ADDR_TABLE_F2_*` | `0x0F50`–`0x0F90` | Table F2 |
| `ADDR_TABLE_F3_*` | `0x0FA0`–`0x0FE0` | Table F3 |

## Power / TDP / cTGP

| Constant | Address |
| :--- | :--- |
| `ADDR_ConfigurableTGP_DynamicBoost_CTRL_BYTE` | `0x0743` |
| `ADDR_ConfigurableTGP_VALUE` | `0x0744` |
| `ADDR_DynamicBoost_TotalProcessingPowerTarget_VALUE` | `0x0745` |
| `ADDR_DynamicBoost_MaxinumTGP_VALUE` | `0x0746` |
| `ADDR_PL1_SETTING_VALUE` | `0x0783` |
| `ADDR_PL2_SETTING_VALUE` | `0x0784` |
| `ADDR_PL4_SETTING_VALUE` | `0x0785` |
| `ADDR_TimAP_TccOffset_Setting` | `0x0786` |
