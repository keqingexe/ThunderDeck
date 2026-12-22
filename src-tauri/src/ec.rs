use serde::{Deserialize, Serialize};
use std::fs::{self, OpenOptions};
use std::path::Path;

const ACPI_CALL_PATH: &str = "/proc/acpi/call";

// Verified Thunderobot RS (ID6) EC Register Addresses (from GCUService.exe)
pub const EC_MAFAN_CONTROL_BYTE: u16 = 0x0751;
pub const FAN_MODE_AUTO: u8 = 0x00;
pub const FAN_MODE_BOOST: u8 = 0x40; // Verified: 2750 -> 4979 RPM on ID6

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FanBoostStatus {
    pub available: bool,
    pub writable: bool,
    pub enabled: bool,
    pub mode_byte: u8,
}

fn acpi_call_exec(expr: &str) -> Result<String, String> {
    fs::write(ACPI_CALL_PATH, format!("{expr}\n"))
        .map_err(|e| format!("/proc/acpi/call yazılamadı: {e}"))?;
    let raw = fs::read_to_string(ACPI_CALL_PATH)
        .map_err(|e| format!("/proc/acpi/call okunamadı: {e}"))?;
    Ok(raw.replace('\0', "").trim().to_string())
}

fn parse_ec_response_byte(res: &str) -> Result<u8, String> {
    let inner = res.trim().trim_start_matches('{').trim_end_matches('}');
    let first = inner
        .split(',')
        .next()
        .ok_or_else(|| format!("Beklenmeyen EC yanıtı: {res}"))?
        .trim();
    let hex_str = first
        .strip_prefix("0x")
        .or_else(|| first.strip_prefix("0X"))
        .unwrap_or(first);
    u8::from_str_radix(hex_str, 16).map_err(|e| format!("EC byte çözülemedi ({first}): {e}"))
}

pub fn read_ec_byte(addr: u16) -> Result<u8, String> {
    let lo = addr & 0xFF;
    let hi = (addr >> 8) & 0xFF;
    let expr = format!("\\_SB.AMW0.WMBC 0 4 b{lo:02x}{hi:02x}000000010000");
    let res = acpi_call_exec(&expr)?;
    parse_ec_response_byte(&res)
}

pub fn write_ec_byte(addr: u16, value: u8) -> Result<(), String> {
    // Safety whitelist: only allow verified registers
    const ALLOWED: &[u16] = &[EC_MAFAN_CONTROL_BYTE];
    if !ALLOWED.contains(&addr) {
        return Err(format!("Güvenlik: EC adresi 0x{addr:04X} izin listesinde değil"));
    }
    let lo = addr & 0xFF;
    let hi = (addr >> 8) & 0xFF;
    let expr = format!("\\_SB.AMW0.WMBC 0 4 b{lo:02x}{hi:02x}{value:02x}0000000000");
    let _ = acpi_call_exec(&expr)?;
    Ok(())
}

pub fn is_available() -> bool {
    Path::new(ACPI_CALL_PATH).exists()
}

pub fn is_writable() -> bool {
    OpenOptions::new()
        .read(true)
        .write(true)
        .open(ACPI_CALL_PATH)
        .is_ok()
}

pub fn get_fan_boost_status() -> FanBoostStatus {
    let available = is_available();
    let writable = available && is_writable();
    if !writable {
        return FanBoostStatus {
            available,
            writable,
            enabled: false,
            mode_byte: 0,
        };
    }
    let mode_byte = read_ec_byte(EC_MAFAN_CONTROL_BYTE).unwrap_or(0);
    FanBoostStatus {
        available,
        writable,
        enabled: (mode_byte & FAN_MODE_BOOST) != 0,
        mode_byte,
    }
}

pub fn set_fan_boost(enabled: bool) -> Result<FanBoostStatus, String> {
    if !is_available() {
        return Err("acpi_call yüklü değil (sudo modprobe acpi_call)".to_string());
    }
    if !is_writable() {
        return Err("/proc/acpi/call izni yok (sudo ./install-udev.sh çalıştır)".to_string());
    }
    let target = if enabled { FAN_MODE_BOOST } else { FAN_MODE_AUTO };
    write_ec_byte(EC_MAFAN_CONTROL_BYTE, target)?;
    Ok(get_fan_boost_status())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_ec_buffer_responses() {
        assert_eq!(parse_ec_response_byte("{0x40, 0x00, 0x00}"), Ok(0x40));
        assert_eq!(parse_ec_response_byte(" 0X0f "), Ok(0x0F));
        assert_eq!(parse_ec_response_byte("{00, 01}"), Ok(0x00));
        assert!(parse_ec_response_byte("Error: AE_NOT_FOUND").is_err());
    }

    #[test]
    fn rejects_non_whitelisted_ec_write() {
        let err = write_ec_byte(0x0769, 0x10).unwrap_err();
        assert!(err.contains("izin listesinde değil"));
    }
}
