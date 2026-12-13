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

mod acl;
mod actions;
mod artifacts;
mod action_process;
mod sysinfo;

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
    // The companion's uninstaller rewrites settings.json with a UTF-8 BOM; JSON
    // readers do not treat it as whitespace, so strip it before parsing.
    let text = text.strip_prefix('\u{feff}').unwrap_or(&text);
    serde_json::from_str(text).map_err(|error| {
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

fn signing_key(
    state_dir: &Path,
    companion_root: Result<PathBuf, String>,
) -> Result<ed25519_dalek::SigningKey, String> {
    // A gateway this shell owns takes precedence; the companion profile is still
    // the source for existing installations that never ran this shell's setup.
    if shell_gateway(state_dir)?.is_some() {
        return shell_signing_key(state_dir);
    }
    let root = companion_root?;
    let (_, _, identity) = load_identity(&root)?;
    identity_signing_key(&identity)
}

fn shell_signing_key(state_dir: &Path) -> Result<ed25519_dalek::SigningKey, String> {
    identity_signing_key(&load_or_create_shell_identity(state_dir)?)
}

fn sign_payload(key: &ed25519_dalek::SigningKey, payload: &str) -> String {
    use ed25519_dalek::Signer;
    URL_SAFE_NO_PAD.encode(key.sign(payload.as_bytes()).to_bytes())
}

fn identity_signing_key(identity: &Value) -> Result<ed25519_dalek::SigningKey, String> {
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

/// Creates the state folder and locks it to this user, SYSTEM and Administrators.
/// The DACL is best effort: a failure leaves the inherited rules in place.
fn ensure_state_dir(dir: &Path) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let _ = acl::restrict_dir(dir);
    Ok(())
}

fn write_json_atomic(path: &Path, value: &Value) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = path.with_extension("json.tmp");
    let text = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
    std::fs::write(&tmp, text).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, path).map_err(|e| e.to_string())
}

fn hex_sha256(text: &str) -> String {
    hex_sha256_bytes(text.as_bytes())
}

fn hex_sha256_bytes(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn url_is_loopback(url: &str) -> bool {
    let rest = url.split_once("://").map(|(_, rest)| rest).unwrap_or("");
    let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
    let host_port = authority.rsplit('@').next().unwrap_or(authority);
    let host = if host_port.starts_with('[') {
        host_port
            .split(']')
            .next()
            .unwrap_or("")
            .trim_start_matches('[')
    } else {
        host_port.split(':').next().unwrap_or("")
    };
    matches!(
        host.to_ascii_lowercase().as_str(),
        "localhost" | "127.0.0.1" | "::1"
    )
}

/// The gateway this shell stores itself, if setup has run. Its token and URL live
/// beside the executable, never in the companion's profile.
fn shell_gateway(state_dir: &Path) -> Result<Option<Value>, String> {
    let path = state_dir.join("gateway.json");
    if !path.exists() {
        return Ok(None);
    }
    let gateway = read_json(&path)?;
    if gateway
        .get("url")
        .and_then(Value::as_str)
        .map(str::trim)
        .unwrap_or_default()
        .is_empty()
    {
        return Err("The saved gateway has no URL. Open Settings and connect it again.".to_owned());
    }
    if gateway
        .get("token")
        .and_then(Value::as_str)
        .map(str::trim)
        .unwrap_or_default()
        .is_empty()
    {
        return Err("The saved gateway has no token. Open Settings and connect it again.".to_owned());
    }
    Ok(Some(gateway))
}

/// The device key this shell generated for its own gateway. The private seed is
/// written to state and never leaves this module.
fn load_or_create_shell_identity(state_dir: &Path) -> Result<Value, String> {
    let _guard = SHELL_IDENTITY_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    // Lock the folder before the seed is written into it.
    ensure_state_dir(state_dir)?;
    let path = state_dir.join("identity.json");
    if path.exists() {
        return read_json(&path);
    }
    let mut seed = [0u8; 32];
    getrandom::getrandom(&mut seed)
        .map_err(|error| format!("Could not generate a device key: {error}"))?;
    let signing = ed25519_dalek::SigningKey::from_bytes(&seed);
    let public = signing.verifying_key().to_bytes();
    let identity = json!({
        "Algorithm": "Ed25519",
        "PrivateKeyBase64": STANDARD.encode(seed),
        "PublicKeyBase64": STANDARD.encode(public),
        "DeviceId": hex_sha256_bytes(&public),
        "CreatedAt": current_ms(),
    });
    write_json_atomic(&path, &identity)?;
    Ok(identity)
}

fn gateway_urls_match(left: &str, right: &str) -> bool {
    let (left, right) = (left.trim(), right.trim());
    left == right
        || matches!((url::Url::parse(left), url::Url::parse(right)), (Ok(left), Ok(right)) if left == right)
}

fn gateway_v2_hint(entry: &Value, url: &str) -> Option<bool> {
    let hint = entry["requiresV2Signature"].as_bool()?;
    let entry_url = entry["url"].as_str()?;
    gateway_urls_match(entry_url, url).then_some(hint)
}

fn companion_v2_hint(root: &Path, url: &str) -> Option<bool> {
    let gateways = read_json(&root.join("gateways.json")).ok()?;
    let entries = gateways["gateways"].as_array()?;
    let active_id = gateways["activeId"].as_str();
    let active = entries
        .iter()
        .find(|entry| active_id.is_some() && entry["id"].as_str() == active_id);
    let active_hint = active.and_then(|entry| {
        if entry["url"].is_string() {
            return gateway_v2_hint(entry, url);
        }
        let hint = entry["requiresV2Signature"].as_bool()?;
        let settings = read_json(&root.join("settings.json")).ok()?;
        gateway_urls_match(settings["GatewayUrl"].as_str()?, url).then_some(hint)
    });
    active_hint.or_else(|| entries.iter().find_map(|entry| gateway_v2_hint(entry, url)))
}

fn prepare_shell_gateway(
    app_dir: &Path,
    companion_root: Option<&Path>,
    url: &str,
    token: &str,
    friendly_name: &str,
    persist: bool,
) -> Result<String, String> {
    let url = url.trim();
    let token = token.trim();
    let friendly_name = friendly_name.trim();
    if !(url.starts_with("ws://") || url.starts_with("wss://")) {
        return Err("The gateway URL must start with ws:// or wss://.".to_owned());
    }
    if url.chars().any(char::is_whitespace) {
        return Err("The gateway URL contains whitespace.".to_owned());
    }
    let rest = url.split_once("://").map(|(_, rest)| rest).unwrap_or("");
    let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
    if authority.is_empty() || authority.starts_with('/') {
        return Err("The gateway URL has no host.".to_owned());
    }
    if authority.contains('@') {
        return Err("Remove the username and password from the gateway URL.".to_owned());
    }
    if token.is_empty() {
        return Err("A gateway token is required.".to_owned());
    }

    let _guard = SHELL_GATEWAY_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let state_dir = app_dir.join("state");
    let hint = shell_gateway(&state_dir)
        .ok()
        .flatten()
        .and_then(|entry| gateway_v2_hint(&entry, url))
        .or_else(|| companion_root.and_then(|root| companion_v2_hint(root, url)));
    let identity = load_or_create_shell_identity(&state_dir)?;
    let mut gateway = json!({
        "version": 1,
        "id": format!("shell-{}", &hex_sha256(url)[..16]),
        "url": url,
        "token": token,
        "friendlyName": friendly_name,
        "deviceId": identity["DeviceId"].as_str().unwrap_or_default(),
        "createdAt": current_ms(),
    });
    if let Some(hint) = hint {
        gateway["requiresV2Signature"] = json!(hint);
    }
    let profile = shell_profile(app_dir, &gateway, &identity)?;
    if persist {
        write_json_atomic(&state_dir.join("gateway.json"), &gateway)?;
    }
    Ok(profile)
}

fn shell_profile(app_dir: &Path, gateway: &Value, identity: &Value) -> Result<String, String> {
    let url = gateway
        .get("url")
        .and_then(Value::as_str)
        .unwrap_or_default();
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
        .unwrap_or_else(|| hex_sha256_bytes(&public_raw));
    let gateway_id = gateway
        .get("id")
        .and_then(Value::as_str)
        .map(str::to_owned)
        .unwrap_or_else(|| format!("shell-{}", &hex_sha256(url)[..16]));

    let payload = json!({
        "profileRoot": app_dir.to_string_lossy(),
        "appDir": app_dir.to_string_lossy(),
        "stateDir": app_dir.join("state").to_string_lossy(),
        "gatewayId": gateway_id,
        "gatewayUrl": url,
        "friendlyName": gateway.get("friendlyName").and_then(Value::as_str),
        "isLocal": url_is_loopback(url),
        "requiresV2Signature": gateway["requiresV2Signature"].as_bool().unwrap_or(false),
        "sharedGatewayToken": gateway.get("token").and_then(Value::as_str),
        "deviceId": device_id,
        "publicKey": URL_SAFE_NO_PAD.encode(&public_raw),
        "operatorToken": null,
        "operatorScopes": null,
        "nodeToken": null,
        "nodeScopes": null,
        "createdAt": gateway.get("createdAt").or_else(|| identity.get("CreatedAt")),
        "settings": { "EnableNodeMode": true }
    });
    serde_json::to_string(&payload).map_err(|e| e.to_string())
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

    /// Stores a gateway this shell owns; the device key is created on first use.
    pub fn save_gateway(url: String, token: String, friendly_name: String) -> Result<String, String> {
        prepare_shell_gateway(
            &app_dir(),
            profile_root().ok().as_deref(),
            &url,
            &token,
            &friendly_name,
            true,
        )
    }

    /// Prepares the shell identity and returns the profile for a setup handshake.
    pub fn preview_gateway(
        url: String,
        token: String,
        friendly_name: String,
    ) -> Result<String, String> {
        prepare_shell_gateway(
            &app_dir(),
            profile_root().ok().as_deref(),
            &url,
            &token,
            &friendly_name,
            false,
        )
    }

    /// Forgets the gateway this shell owns; a companion profile, if any, is used again.
    pub fn clear_gateway() -> Result<(), String> {
        let _guard = SHELL_GATEWAY_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let path = app_dir().join("state").join("gateway.json");
        if path.exists() {
            std::fs::remove_file(path).map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    /// The active gateway and identity, with no private key in the payload.
    pub fn load() -> Result<String, String> {
        let app_dir = app_dir();
        let state_dir = app_dir.join("state");
        if let Some(gateway) = shell_gateway(&state_dir)? {
            let identity = load_or_create_shell_identity(&state_dir)?;
            return shell_profile(&app_dir, &gateway, &identity);
        }
        let root = profile_root()?;
        // A machine that never had the companion is a first run, not a failure: setup
        // writes this shell's own gateway, so there is nothing to load yet.
        if !root.join("settings.json").is_file() {
            return Ok(String::new());
        }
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
            "appDir": app_dir.to_string_lossy(),
            "stateDir": state_dir.to_string_lossy(),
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
        let key = signing_key(&app_dir().join("state"), profile_root())?;
        Ok(sign_payload(&key, &payload))
    }

    /// Signs a setup challenge with the shell identity while the saved profile is still active.
    pub fn sign_shell(payload: String) -> Result<String, String> {
        let key = shell_signing_key(&app_dir().join("state"))?;
        Ok(sign_payload(&key, &payload))
    }

    /// `device.info`'s payload.
    pub fn device_info() -> String {
        json!({
            "deviceName": std::env::var("COMPUTERNAME").unwrap_or_else(|_| "Windows".to_owned()),
            "modelIdentifier": std::env::var("PROCESSOR_IDENTIFIER").unwrap_or_default(),
            "systemName": "Windows",
            "systemVersion": std::env::var("OS").unwrap_or_else(|_| "Windows".to_owned()),
            // Cargo.toml carries the version from version.json (tools/version.ts).
            "appVersion": env!("CARGO_PKG_VERSION"),
            "appBuild": env!("CARGO_PKG_VERSION"),
            "locale": "en-US"
        })
        .to_string()
    }

    /// `device.status`'s payload, limited to sections this shell can collect.
    pub fn device_status(sections: String) -> Result<String, String> {
        let wanted: Vec<String> = serde_json::from_str(&sections).unwrap_or_default();
        let known = ["os", "cpu", "memory", "disk", "battery", "network"];
        for section in &wanted {
            if !known.contains(&section.to_lowercase().as_str()) {
                return Err(format!("Unknown sections: {section}"));
            }
        }
        let all = wanted.is_empty();
        let pick = |name: &str| all || wanted.iter().any(|s| s.eq_ignore_ascii_case(name));
        let mut out = serde_json::Map::new();
        out.insert(
            "collectedAt".into(),
            json!(sysinfo::iso8601_ms(current_ms() as u128)),
        );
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
            out.insert("battery".into(), sysinfo::battery());
        }
        if pick("disk") {
            out.insert("disk".into(), sysinfo::disk());
        }
        if pick("network") {
            out.insert("network".into(), sysinfo::network());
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

    /// Appends the line as given to state/shell.log; rotated at 1 MB.
    pub fn log(line: String) {
        use std::io::Write;
        let dir = app_dir().join("state");
        let _ = ensure_state_dir(&dir);
        let path = dir.join("shell.log");
        if std::fs::metadata(&path).map(|m| m.len() > 1024 * 1024).unwrap_or(false) {
            let _ = std::fs::remove_file(&path);
        }
        let _ = acl::restrict_file(&path);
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
        ensure_state_dir(&dir)?;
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
static SHELL_GATEWAY_LOCK: StdMutex<()> = StdMutex::new(());
static SHELL_IDENTITY_LOCK: StdMutex<()> = StdMutex::new(());

#[cfg(test)]
mod tests {
    use super::*;

    struct TempProfile(PathBuf);

    impl TempProfile {
        fn new() -> Self {
            let mut suffix = [0u8; 16];
            getrandom::getrandom(&mut suffix).unwrap();
            let path = std::env::temp_dir().join(format!(
                "openclaw-profile-{}",
                URL_SAFE_NO_PAD.encode(suffix)
            ));
            std::fs::create_dir(&path).unwrap();
            Self(path)
        }
    }

    impl Drop for TempProfile {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn preview_preserves_saved_gateway_and_matches_save() {
        let root = TempProfile::new();
        let path = root.0.join("state").join("gateway.json");
        let existing = b"{\"version\":1,\"url\":\"ws://localhost:18789\",\"token\":\"old\",\"requiresV2Signature\":true}";
        std::fs::create_dir(path.parent().unwrap()).unwrap();
        std::fs::write(&path, existing).unwrap();

        let candidate = |persist| -> Value {
            let profile = prepare_shell_gateway(
                &root.0,
                None,
                "  wss://new.example/gateway  ",
                " new-token ",
                " New ",
                persist,
            )
            .unwrap();
            serde_json::from_str(&profile).unwrap()
        };
        let mut preview = candidate(false);
        assert_eq!(std::fs::read(&path).unwrap(), existing);
        assert_eq!(preview["gatewayUrl"], "wss://new.example/gateway");
        assert_eq!(preview["sharedGatewayToken"], "new-token");
        assert_eq!(preview["friendlyName"], "New");
        assert_eq!(preview["requiresV2Signature"], false);
        assert!(preview.get("PrivateKeyBase64").is_none());
        assert!(preview["operatorToken"].is_null());
        assert!(preview["nodeToken"].is_null());

        let mut saved = candidate(true);
        assert_eq!(read_json(&path).unwrap()["version"], 1);
        assert_eq!(read_json(&path).unwrap()["url"], saved["gatewayUrl"]);
        assert!(preview["createdAt"].take().is_number());
        assert!(saved["createdAt"].take().is_number());
        assert_eq!(preview, saved);
    }

    #[test]
    fn preview_signer_uses_shell_identity_without_changing_active_signer() {
        use ed25519_dalek::{Signature, VerifyingKey};

        let root = TempProfile::new();
        let state_dir = root.0.join("state");
        let companion = root.0.join("companion");
        let companion_key = ed25519_dalek::SigningKey::from_bytes(&[7u8; 32]);
        write_json_atomic(&companion.join("settings.json"), &json!({})).unwrap();
        write_json_atomic(
            &companion.join("gateways.json"),
            &json!({"activeId": "active", "gateways": [{"id": "active"}]}),
        )
        .unwrap();
        write_json_atomic(
            &companion.join("gateways/active/device-key-ed25519.json"),
            &json!({"PrivateKeyBase64": STANDARD.encode(companion_key.to_bytes())}),
        )
        .unwrap();

        let candidate = |persist| {
            prepare_shell_gateway(
                &root.0,
                Some(&companion),
                "ws://localhost:18789",
                "token",
                "",
                persist,
            )
            .unwrap()
        };
        let payload = "connect payload — UTF-8";
        let normal_signature = || {
            sign_payload(
                &signing_key(&state_dir, Ok(companion.clone())).unwrap(),
                payload,
            )
        };
        let original_signature = normal_signature();
        assert_eq!(original_signature, sign_payload(&companion_key, payload));

        let preview: Value = serde_json::from_str(&candidate(false)).unwrap();
        let shell_signature = sign_payload(&shell_signing_key(&state_dir).unwrap(), payload);
        let public_bytes: [u8; 32] = URL_SAFE_NO_PAD
            .decode(preview["publicKey"].as_str().unwrap())
            .unwrap()
            .try_into()
            .unwrap();
        let signature =
            Signature::from_slice(&URL_SAFE_NO_PAD.decode(&shell_signature).unwrap()).unwrap();
        VerifyingKey::from_bytes(&public_bytes)
            .unwrap()
            .verify_strict(payload.as_bytes(), &signature)
            .unwrap();
        assert!(!state_dir.join("gateway.json").exists());
        assert_ne!(shell_signature, original_signature);
        assert_eq!(normal_signature(), original_signature);

        let saved: Value = serde_json::from_str(&candidate(true)).unwrap();
        assert_eq!(saved["publicKey"], preview["publicKey"]);
        assert_eq!(normal_signature(), shell_signature);
    }

    #[test]
    fn preview_and_save_preserve_matching_v2_hint() {
        let root = TempProfile::new();
        let companion = root.0.join("companion");
        let state_dir = root.0.join("state");
        let gateway_path = state_dir.join("gateway.json");
        let legacy_gateway = json!({"version": 1, "url": "wss://example.test", "token": "old"});
        write_json_atomic(&gateway_path, &legacy_gateway).unwrap();
        let identity = load_or_create_shell_identity(&state_dir).unwrap();
        let legacy_profile: Value =
            serde_json::from_str(&shell_profile(&root.0, &legacy_gateway, &identity).unwrap())
                .unwrap();
        assert_eq!(legacy_profile["requiresV2Signature"], false);
        assert_eq!(
            legacy_profile["gatewayId"],
            format!("shell-{}", &hex_sha256("wss://example.test")[..16])
        );

        write_json_atomic(
            &companion.join("gateways.json"),
            &json!({
                "activeId": "active",
                "gateways": [
                    {"id": "active", "requiresV2Signature": true},
                    {"id": "other", "url": "wss://example.test/other", "requiresV2Signature": true}
                ]
            }),
        )
        .unwrap();
        write_json_atomic(
            &companion.join("settings.json"),
            &json!({"GatewayUrl": "wss://EXAMPLE.test:443/"}),
        )
        .unwrap();
        let candidate = |url, companion_root, persist| -> Value {
            let profile =
                prepare_shell_gateway(&root.0, companion_root, url, "token", "", persist).unwrap();
            serde_json::from_str(&profile).unwrap()
        };
        let url = "wss://example.test";
        for addr in [url, "wss://example.test/other"] {
            assert_eq!(
                candidate(addr, Some(&companion), false)["requiresV2Signature"],
                true
            );
        }
        assert_eq!(
            candidate("wss://example.test/unrelated", Some(&companion), false)["requiresV2Signature"],
            false
        );
        assert_eq!(read_json(&gateway_path).unwrap(), legacy_gateway);
        assert_eq!(
            candidate(url, Some(&companion), true)["requiresV2Signature"],
            true
        );

        let mut persisted = read_json(&gateway_path).unwrap();
        assert_eq!(persisted["requiresV2Signature"], true);
        assert_eq!(
            candidate("wss://example.test/", None, false)["requiresV2Signature"],
            true
        );
        let reloaded: Value =
            serde_json::from_str(&shell_profile(&root.0, &persisted, &identity).unwrap()).unwrap();
        assert_eq!(reloaded["requiresV2Signature"], true);

        persisted["requiresV2Signature"] = json!(false);
        write_json_atomic(&gateway_path, &persisted).unwrap();
        assert_eq!(
            candidate(url, Some(&companion), false)["requiresV2Signature"],
            false
        );
    }

    #[test]
    fn invalid_preview_has_the_same_validation_as_save() {
        let root = TempProfile::new();
        let candidate = |persist| {
            prepare_shell_gateway(&root.0, None, "http://example.test", "token", "", persist)
        };
        assert_eq!(candidate(false).unwrap_err(), candidate(true).unwrap_err());
        assert!(!root.0.join("state").exists());
    }

    #[test]
    fn bom_prefixed_profile_json_is_read() {
        let root = std::env::temp_dir().join(format!("openclaw-bom-{}", std::process::id()));
        std::fs::create_dir_all(&root).unwrap();
        let path = root.join("settings.json");
        std::fs::write(&path, "\u{feff}{\"GatewayUrl\":\"ws://gateway.invalid\"}").unwrap();
        let value = read_json(&path).unwrap();
        assert_eq!(value["GatewayUrl"], "ws://gateway.invalid");
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn loopback_detection_handles_ipv6_and_lan() {
        assert!(url_is_loopback("ws://localhost:18789"));
        assert!(url_is_loopback("ws://127.0.0.1:18789/path"));
        assert!(url_is_loopback("wss://[::1]:18789"));
        assert!(!url_is_loopback("ws://192.0.2.10:18789"));
    }

    #[test]
    fn shell_signing_key_round_trips() {
        let seed = [7u8; 32];
        let identity = json!({ "PrivateKeyBase64": STANDARD.encode(seed) });
        assert_eq!(identity_signing_key(&identity).unwrap().to_bytes(), seed);
    }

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
