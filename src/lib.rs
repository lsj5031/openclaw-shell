//! Native side of OpenClaw Shell.
//!
//! The Ed25519 seed never leaves this module: TSX asks for a signature over a
//! payload string and gets back base64url. Profile files are read-only; the
//! shell's own state lives beside the executable.

use base64::Engine;
use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use nsh_core::prelude::*;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::sync::Mutex as StdMutex;

mod actions;
mod artifacts;
mod action_process;

#[native_module("openclaw-shell/native")]
fn native(registry: &mut Registry) {
    registry.module::<Profile>();
}

/// Profile reads, signing and portable state.
#[module]
pub struct Profile;

fn profile_root() -> Result<PathBuf, String> {
    std::env::var_os("APPDATA")
        .map(|p| PathBuf::from(p).join("OpenClawTray"))
        .ok_or_else(|| "APPDATA is not set".to_owned())
}

fn read_json(path: &Path) -> Result<Value, String> {
    let name = path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("profile file");
    let text = std::fs::read_to_string(path).map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound && name == "settings.json" {
            "OpenClaw profile not found. Start the OpenClaw desktop app once, finish pairing, then reopen OpenClaw Shell."
                .to_owned()
        } else if error.kind() == std::io::ErrorKind::NotFound {
            format!(
                "OpenClaw profile is incomplete: {name} is missing. Start the OpenClaw desktop app once, finish pairing, then reopen OpenClaw Shell."
            )
        } else {
            format!(
                "Could not read the OpenClaw profile file {name}: {error}. Check %APPDATA%\\OpenClawTray, then reopen OpenClaw Shell."
            )
        }
    })?;
    serde_json::from_str(&text).map_err(|error| {
        format!(
            "The OpenClaw profile file {name} is not valid JSON: {error}. Open the OpenClaw desktop app once so it rewrites the profile, then reopen OpenClaw Shell."
        )
    })
}

fn app_dir() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        let name = exe
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        // Under `nsh run` the executable is the CLI itself, not the app.
        if name == "nsh.exe" || name == "nsh" {
            if let Ok(cwd) = std::env::current_dir() {
                return cwd;
            }
        }
        if let Some(parent) = exe.parent() {
            return parent.to_path_buf();
        }
    }
    PathBuf::from(".")
}

fn identity_path(root: &Path, gateways: &Value, active_id: &str) -> Result<PathBuf, String> {
    let entry = gateways
        .get("gateways")
        .and_then(Value::as_array)
        .and_then(|list| list.iter().find(|g| g.get("id").and_then(Value::as_str) == Some(active_id)))
        .ok_or_else(|| format!("gateway {active_id} is not in gateways.json"))?;
    let dir = entry
        .get("identityDirName")
        .and_then(Value::as_str)
        .unwrap_or(active_id);
    Ok(root.join("gateways").join(dir).join("device-key-ed25519.json"))
}

fn load_identity(root: &Path) -> Result<(Value, Value, Value), String> {
    let settings = read_json(&root.join("settings.json"))?;
    let gateways = read_json(&root.join("gateways.json"))?;
    let active_id = gateways
        .get("activeId")
        .and_then(Value::as_str)
        .ok_or("gateways.json has no activeId")?
        .to_owned();
    let identity = read_json(&identity_path(root, &gateways, &active_id)?)?;
    Ok((settings, gateways, identity))
}

fn signing_key() -> Result<ed25519_dalek::SigningKey, String> {
    let root = profile_root()?;
    let (_, _, identity) = load_identity(&root)?;
    let encoded = identity
        .get("PrivateKeyBase64")
        .and_then(Value::as_str)
        .ok_or("identity has no PrivateKeyBase64")?;
    let seed = STANDARD
        .decode(encoded)
        .map_err(|e| format!("PrivateKeyBase64: {e}"))?;
    let seed_len = seed.len();
    let bytes: [u8; 32] = seed
        .try_into()
        .map_err(|_| format!("expected a 32-byte seed, got {seed_len}"))?;
    Ok(ed25519_dalek::SigningKey::from_bytes(&bytes))
}

#[module]
impl Profile {
    pub async fn open_artifact_pdf(name: String, data: String) -> Result<Option<String>, String> {
        tokio::task::spawn_blocking(move || {
            artifacts::open_pdf(&app_dir().join("state").join("artifacts"), &name, &data)
        }).await.map_err(|error| error.to_string())?
    }

    pub async fn save_artifact_pdf(name: String, data: String) -> Result<String, String> {
        tokio::task::spawn_blocking(move || {
            artifacts::save_pdf(&app_dir().join("state").join("artifacts"), &name, &data)
                .map(|path| path.to_string_lossy().into_owned())
        }).await.map_err(|error| error.to_string())?
    }

    /// The active gateway and identity, with no private key in the payload.
    pub fn load() -> Result<String, String> {
        let root = profile_root()?;
        let (settings, gateways, identity) = load_identity(&root)?;
        let active_id = gateways["activeId"].as_str().unwrap_or_default();
        let entry = gateways["gateways"]
            .as_array()
            .and_then(|list| list.iter().find(|g| g["id"] == active_id))
            .cloned()
            .unwrap_or(Value::Null);
        let public_standard = identity
            .get("PublicKeyBase64")
            .and_then(Value::as_str)
            .ok_or("identity has no PublicKeyBase64")?;
        let public_raw = STANDARD
            .decode(public_standard)
            .map_err(|e| format!("PublicKeyBase64: {e}"))?;
        let device_id = identity
            .get("DeviceId")
            .and_then(Value::as_str)
            .map(str::to_owned)
            .unwrap_or_else(|| {
                let digest = Sha256::digest(&public_raw);
                digest.iter().map(|b| format!("{b:02x}")).collect()
            });

        let payload = json!({
            "profileRoot": root.to_string_lossy(),
            "appDir": app_dir().to_string_lossy(),
            "stateDir": Self::state_dir(),
            "gatewayId": active_id,
            "gatewayUrl": entry.get("url").and_then(Value::as_str)
                .or_else(|| settings.get("GatewayUrl").and_then(Value::as_str)),
            "friendlyName": entry.get("friendlyName").and_then(Value::as_str),
            "isLocal": entry.get("isLocal").and_then(Value::as_bool).unwrap_or(false),
            "requiresV2Signature": entry.get("requiresV2Signature").and_then(Value::as_bool).unwrap_or(false),
            "sharedGatewayToken": entry.get("sharedGatewayToken").and_then(Value::as_str),
            "deviceId": device_id,
            "publicKey": URL_SAFE_NO_PAD.encode(&public_raw),
            "operatorToken": identity.get("DeviceToken").and_then(Value::as_str),
            "operatorScopes": identity.get("DeviceTokenScopes"),
            "nodeToken": identity.get("NodeDeviceToken").and_then(Value::as_str),
            "nodeScopes": identity.get("NodeDeviceTokenScopes"),
            "createdAt": identity.get("CreatedAt"),
            "settings": settings,
        });
        serde_json::to_string(&payload).map_err(|e| e.to_string())
    }

    /// Ed25519 over the UTF-8 payload, base64url without padding.
    pub fn sign(payload: String) -> Result<String, String> {
        use ed25519_dalek::Signer;
        Ok(URL_SAFE_NO_PAD.encode(signing_key()?.sign(payload.as_bytes()).to_bytes()))
    }

    /// `device.info`'s payload.
    pub fn device_info() -> String {
        json!({
            "deviceName": std::env::var("COMPUTERNAME").unwrap_or_else(|_| "Windows".to_owned()),
            "modelIdentifier": std::env::var("PROCESSOR_IDENTIFIER").unwrap_or_default(),
            "systemName": "Windows",
            "systemVersion": std::env::var("OS").unwrap_or_else(|_| "Windows".to_owned()),
            "appVersion": "0.1.0",
            "appBuild": "0.1.0",
            "locale": "en-US"
        })
        .to_string()
    }

    /// `device.status`'s payload, limited to sections this shell can collect.
    pub fn device_status(sections: String) -> Result<String, String> {
        let wanted: Vec<String> = serde_json::from_str(&sections).unwrap_or_default();
        let known = ["os", "cpu", "memory", "disk", "battery"];
        for section in &wanted {
            if !known.contains(&section.to_lowercase().as_str()) {
                return Err(format!("Unknown sections: {section}"));
            }
        }
        let all = wanted.is_empty();
        let pick = |name: &str| all || wanted.iter().any(|s| s.eq_ignore_ascii_case(name));
        let mut out = serde_json::Map::new();
        out.insert("collectedAt".into(), json!(current_ms()));
        if pick("os") {
            out.insert(
                "os".into(),
                json!({
                    "name": "Windows",
                    "arch": std::env::consts::ARCH,
                    "version": std::env::var("OS").unwrap_or_default()
                }),
            );
        }
        if pick("cpu") {
            out.insert(
                "cpu".into(),
                json!({
                    "count": std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1),
                    "identifier": std::env::var("PROCESSOR_IDENTIFIER").unwrap_or_default()
                }),
            );
        }
        if pick("memory") {
            out.insert("memory".into(), memory_info());
        }
        if pick("battery") {
            out.insert(
                "battery".into(),
                json!({"level": null, "state": "unknown", "lowPowerModeEnabled": false}),
            );
        }
        if pick("disk") {
            out.insert("disk".into(), json!({"error": "not collected"}));
        }
        out.insert("thermal".into(), json!({"state": "nominal"}));
        out.insert("uptimeSeconds".into(), json!(uptime_seconds()));
        serde_json::to_string(&out).map_err(|e| e.to_string())
    }

    /// Authorizes Tier B against durable policy. Runs require direct executable argv.
    pub async fn invoke_action(command: String, params: String, timeout_ms: u32) -> Result<String, String> {
        use std::time::{Duration, Instant};
        let Ok(slot) = actions::WorkerSlot::acquire() else {
            return Ok(json!({"error":{"code":"BUSY","message":"All action workers are busy"}}).to_string());
        };
        let started = Instant::now();
        let budget = Duration::from_millis(timeout_ms.clamp(1, 30_000).into());
        let is_run = command == "system.run";
        let worker_budget = budget - (budget / 8).min(Duration::from_millis(50));
        let worker = blocking(move || {
            let _slot = slot;
            actions::invoke(&app_dir().join("state/config.json"), &command, &params, started, worker_budget)
        });
        match tokio::time::timeout_at((started + budget).into(), worker).await {
            Ok(result) => result.map_err(|_| "Action worker failed".to_owned()),
            Err(_) if is_run => Ok(json!({"payload": {"timedOut":true,"success":false,
                "stdout":"","stderr":"","error":"Action deadline exceeded","truncated":true}}).to_string()),
            Err(_) => Ok(json!({"error":{"code":"TIMEOUT","message":"Action deadline exceeded"}}).to_string()),
        }
    }

    /// Milliseconds since the Unix epoch.
    pub fn now_ms() -> f64 {
        current_ms()
    }

    /// The shell's own state directory, beside the executable.
    pub fn state_dir() -> String {
        app_dir().join("state").to_string_lossy().into_owned()
    }

    /// Appends a redacted line to state/shell.log; rotated at 1 MB.
    pub fn log(line: String) {
        use std::io::Write;
        let dir = app_dir().join("state");
        let _ = std::fs::create_dir_all(&dir);
        let path = dir.join("shell.log");
        if std::fs::metadata(&path).map(|m| m.len() > 1024 * 1024).unwrap_or(false) {
            let _ = std::fs::remove_file(&path);
        }
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
            let _ = writeln!(file, "{stamp} {line}");
        }
    }

    /// The saved state JSON, or an empty string when there is none.
    pub fn read_state() -> String {
        std::fs::read_to_string(app_dir().join("state").join("config.json")).unwrap_or_default()
    }

    /// Writes the state atomically (temp file then rename).
    pub fn write_state(contents: String) -> Result<(), String> {
        let dir = app_dir().join("state");
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let tmp = dir.join("config.json.tmp");
        std::fs::write(&tmp, contents).map_err(|e| e.to_string())?;
        std::fs::rename(&tmp, dir.join("config.json")).map_err(|e| e.to_string())
    }

    /// Whether the WinUI app is running; its node would collide with ours.
    pub fn old_app_running() -> bool {
        use windows_sys::Win32::Foundation::CloseHandle;
        use windows_sys::Win32::System::Diagnostics::ToolHelp::{
            CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW,
            TH32CS_SNAPPROCESS,
        };
        unsafe {
            let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
            if snapshot.is_null() {
                return false;
            }
            let mut entry: PROCESSENTRY32W = std::mem::zeroed();
            entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
            let mut walking = Process32FirstW(snapshot, &mut entry) != 0;
            while walking {
                let len = entry
                    .szExeFile
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.szExeFile.len());
                let name = String::from_utf16_lossy(&entry.szExeFile[..len]);
                if name.eq_ignore_ascii_case("OpenClawTray.exe")
                    || name.eq_ignore_ascii_case("OpenClaw.Tray.WinUI.exe")
                {
                    CloseHandle(snapshot);
                    return true;
                }
                walking = Process32NextW(snapshot, &mut entry) != 0;
            }
            CloseHandle(snapshot);
            false
        }
    }

    /// Takes the cross-folder node ownership mutex; false when another copy holds it.
    pub fn acquire_node_lock(name: String) -> bool {
        use windows_sys::Win32::Foundation::{ERROR_ALREADY_EXISTS, GetLastError};
        use windows_sys::Win32::System::Threading::CreateMutexW;

        let mut guard = NODE_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        if guard.is_some() {
            return true;
        }
        let wide: Vec<u16> = name.encode_utf16().chain(std::iter::once(0)).collect();
        let handle = unsafe { CreateMutexW(std::ptr::null(), 0, wide.as_ptr()) };
        if handle.is_null() {
            return false;
        }
        let already = unsafe { GetLastError() } == ERROR_ALREADY_EXISTS;
        if already {
            unsafe { windows_sys::Win32::Foundation::CloseHandle(handle) };
            return false;
        }
        *guard = Some(handle as isize);
        true
    }

    /// Gives the node ownership mutex back.
    pub fn release_node_lock() {
        use windows_sys::Win32::Foundation::CloseHandle;
        use windows_sys::Win32::System::Threading::ReleaseMutex;

        let mut guard = NODE_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(raw) = guard.take() {
            let handle = raw as *mut std::ffi::c_void;
            unsafe {
                ReleaseMutex(handle);
                CloseHandle(handle);
            }
        }
    }

}

fn current_ms() -> f64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as f64)
        .unwrap_or(0.0)
}

fn uptime_seconds() -> f64 {
    use windows_sys::Win32::System::SystemInformation::GetTickCount64;
    unsafe { GetTickCount64() as f64 / 1000.0 }
}

fn memory_info() -> Value {
    use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    let mut status: MEMORYSTATUSEX = unsafe { std::mem::zeroed() };
    status.dwLength = std::mem::size_of::<MEMORYSTATUSEX>() as u32;
    let ok = unsafe { GlobalMemoryStatusEx(&mut status) };
    if ok == 0 {
        return json!({"error": "unavailable"});
    }
    json!({
        "totalBytes": status.ullTotalPhys,
        "freeBytes": status.ullAvailPhys,
        "loadPercent": status.dwMemoryLoad
    })
}

static NODE_LOCK: StdMutex<Option<isize>> = StdMutex::new(None);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_profile_file_returns_guidance_without_a_raw_path() {
        let root = std::env::temp_dir().join(format!("openclaw-profile-{}", std::process::id()));
        let message = read_json(&root.join("settings.json")).unwrap_err();
        assert!(message.contains("OpenClaw profile not found"));
        assert!(!message.contains("settings.json"));
        assert!(message.contains("Start the OpenClaw desktop app"));
        assert!(!message.contains(&root.to_string_lossy().to_string()));
    }
}
