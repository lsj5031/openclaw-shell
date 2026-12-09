//! Collectors for `device.status`: battery, disk volumes, network, ISO time.
//!
//! windows-sys only. Media, thermal and camera stay out of this module.

use serde_json::{Value, json};

/// Milliseconds since the Unix epoch as ISO 8601 UTC, for `collectedAt`.
pub(super) fn iso8601_ms(milliseconds: u128) -> String {
    let seconds = milliseconds / 1000;
    let millis = milliseconds % 1000;
    let days = (seconds / 86_400) as i64;
    let in_day = (seconds % 86_400) as u32;
    let (year, month, day) = civil_from_days(days);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.{millis:03}Z",
        in_day / 3600,
        (in_day % 3600) / 60,
        in_day % 60
    )
}

/// Days since 1970-01-01 to a calendar date (Howard Hinnant's civil_from_days).
fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let shifted = days + 719_468;
    let era = if shifted >= 0 { shifted } else { shifted - 146_096 } / 146_097;
    let day_of_era = shifted - era * 146_097;
    let year_of_era =
        (day_of_era - day_of_era / 1460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let year = year_of_era + era * 400;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let month_prime = (5 * day_of_year + 2) / 153;
    let day = (day_of_year - (153 * month_prime + 2) / 5 + 1) as u32;
    let month = if month_prime < 10 { month_prime + 3 } else { month_prime - 9 } as u32;
    (if month <= 2 { year + 1 } else { year }, month, day)
}

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(std::iter::once(0)).collect()
}

/// The legacy `battery` shape, filled from `GetSystemPowerStatus`.
pub(super) fn battery() -> Value {
    use windows_sys::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};

    let mut status: SYSTEM_POWER_STATUS = unsafe { std::mem::zeroed() };
    if unsafe { GetSystemPowerStatus(&mut status) } == 0 {
        return json!({
            "level": null, "state": "unknown", "lowPowerModeEnabled": false,
            "present": false, "chargePercent": null, "isCharging": false,
            "estimatedMinutesRemaining": null, "error": "collection failed"
        });
    }
    // 128 is BATTERY_FLAG_NO_BATTERY, 255 is "unknown" for the percentage.
    let present = status.BatteryFlag != 128;
    let level = (present && status.BatteryLifePercent != 255).then_some(status.BatteryLifePercent);
    let charging = status.BatteryFlag & 8 != 0;
    // Same mapping as the companion tray: charging, else a reading, else unknown.
    let state = if charging {
        "charging"
    } else if level.is_some() {
        "discharging"
    } else {
        "unknown"
    };
    let minutes = (state == "discharging" && status.BatteryLifeTime != u32::MAX)
        .then(|| status.BatteryLifeTime / 60);
    json!({
        "level": level,
        "state": state,
        "lowPowerModeEnabled": false,
        "present": present,
        "chargePercent": level,
        "isCharging": charging,
        "estimatedMinutesRemaining": minutes
    })
}

/// `{ drives: [{ name, label, totalBytes, freeBytes, usagePercent, format }] }`
/// for each ready fixed drive, like the companion tray reports.
pub(super) fn disk() -> Value {
    use windows_sys::Win32::Storage::FileSystem::{
        GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives, GetVolumeInformationW,
    };

    const DRIVE_FIXED: u32 = 3;
    let mask = unsafe { GetLogicalDrives() };
    let mut drives = Vec::new();
    for index in 0..26u32 {
        if mask & (1 << index) == 0 {
            continue;
        }
        let root = format!("{}:\\", (b'A' + index as u8) as char);
        let path = wide(&root);
        if unsafe { GetDriveTypeW(path.as_ptr()) } != DRIVE_FIXED {
            continue;
        }
        let (mut available, mut total, mut free) = (0u64, 0u64, 0u64);
        if unsafe { GetDiskFreeSpaceExW(path.as_ptr(), &mut available, &mut total, &mut free) } == 0 {
            continue;
        }
        let mut label = [0u16; 261];
        let mut filesystem = [0u16; 32];
        let labelled = unsafe {
            GetVolumeInformationW(
                path.as_ptr(),
                label.as_mut_ptr(),
                label.len() as u32,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                filesystem.as_mut_ptr(),
                filesystem.len() as u32,
            )
        } != 0;
        let text = |buffer: &[u16]| {
            let length = buffer.iter().position(|&unit| unit == 0).unwrap_or(buffer.len());
            String::from_utf16_lossy(&buffer[..length])
        };
        let usage = if total == 0 {
            0.0
        } else {
            ((1.0 - available as f64 / total as f64) * 1000.0).round() / 10.0
        };
        drives.push(json!({
            "name": root,
            "label": if labelled { text(&label) } else { String::new() },
            "totalBytes": total,
            "freeBytes": available,
            "usagePercent": usage,
            "format": if labelled { text(&filesystem) } else { String::new() }
        }));
    }
    json!({ "drives": drives })
}

/// `{ status, isExpensive, isConstrained, interfaces }` from adapter state.
pub(super) fn network() -> Value {
    use windows_sys::Win32::NetworkManagement::IpHelper::{
        GetAdaptersAddresses, IP_ADAPTER_ADDRESSES_LH,
    };

    const AF_UNSPEC: u32 = 0;
    const SKIP: u32 = 0x8 | 0x4 | 0x2; // DNS servers, multicast, anycast
    const IF_OPER_STATUS_UP: i32 = 1; // IF_OPER_STATUS is an i32 in windows-sys
    const ERROR_BUFFER_OVERFLOW: u32 = 111;

    let mut size: u32 = 16 * 1024;
    loop {
        // u64 words keep the adapter list 8-byte aligned.
        let mut buffer: Vec<u64> = vec![0; size.div_ceil(8) as usize];
        let result = unsafe {
            GetAdaptersAddresses(
                AF_UNSPEC,
                SKIP,
                std::ptr::null(),
                buffer.as_mut_ptr() as *mut IP_ADAPTER_ADDRESSES_LH,
                &mut size,
            )
        };
        if result == ERROR_BUFFER_OVERFLOW {
            if size > 4 * 1024 * 1024 {
                break;
            }
            continue;
        }
        if result != 0 {
            break;
        }
        let mut kinds: Vec<&str> = Vec::new();
        let mut current = buffer.as_ptr() as *const IP_ADAPTER_ADDRESSES_LH;
        while !current.is_null() {
            let adapter = unsafe { &*current };
            if adapter.OperStatus == IF_OPER_STATUS_UP {
                let kind = match adapter.IfType {
                    71 => "wifi",
                    6 => "wired",
                    23 | 243 | 244 => "cellular",
                    _ => "other",
                };
                if !kinds.contains(&kind) {
                    kinds.push(kind);
                }
            }
            current = adapter.Next;
        }
        return json!({
            "status": if kinds.is_empty() { "unsatisfied" } else { "satisfied" },
            "isExpensive": false,
            "isConstrained": false,
            "interfaces": kinds
        });
    }
    json!({
        "status": "unsatisfied", "isExpensive": false, "isConstrained": false,
        "interfaces": [], "error": "collection failed"
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn iso_time_matches_known_instants() {
        assert_eq!(iso8601_ms(0), "1970-01-01T00:00:00.000Z");
        assert_eq!(iso8601_ms(1_700_000_000_123), "2023-11-14T22:13:20.123Z");
        assert_eq!(iso8601_ms(1_735_689_600_000), "2025-01-01T00:00:00.000Z");
        assert_eq!(iso8601_ms(951_782_400_000), "2000-02-29T00:00:00.000Z");
    }

    #[test]
    fn battery_has_a_level_or_an_unknown_state() {
        let value = battery();
        match &value["level"] {
            Value::Null => assert_eq!(value["state"], "unknown"),
            Value::Number(level) => {
                assert!(level.as_u64().is_some_and(|level| level <= 100));
                assert!(matches!(value["state"].as_str(), Some("charging" | "discharging")));
            }
            other => panic!("level is not a number or null: {other}"),
        }
        assert_eq!(value["lowPowerModeEnabled"], false);
    }

    #[test]
    fn disk_lists_ready_fixed_volumes_with_bytes() {
        let value = disk();
        let drives = value["drives"].as_array().expect("drives array");
        assert!(!drives.is_empty(), "expected at least the system volume");
        for drive in drives {
            let name = drive["name"].as_str().unwrap();
            assert_eq!(name.len(), 3, "drive name {name}");
            assert!(name.ends_with(":\\"));
            assert!(drive["totalBytes"].as_u64().unwrap() > 0);
            assert!(drive["freeBytes"].as_u64().unwrap() <= drive["totalBytes"].as_u64().unwrap());
            assert!(drive["usagePercent"].as_f64().unwrap() >= 0.0);
            assert!(drive["format"].is_string());
        }
    }

    #[test]
    fn network_reports_up_interfaces_only() {
        let value = network();
        let status = value["status"].as_str().unwrap();
        assert!(matches!(status, "satisfied" | "unsatisfied"));
        let kinds = value["interfaces"].as_array().unwrap();
        for kind in kinds {
            assert!(matches!(kind.as_str(), Some("wifi" | "wired" | "cellular" | "other")));
        }
        assert_eq!(status == "satisfied", !kinds.is_empty());
    }
}
