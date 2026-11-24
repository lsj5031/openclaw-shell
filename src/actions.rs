use serde::Deserialize;
use serde_json::{Value, json};
use std::fs::File;
use std::io::Read;
use std::path::Path;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Duration, Instant};

static WORKERS: AtomicUsize = AtomicUsize::new(0);

pub(super) struct WorkerSlot;

impl WorkerSlot {
    pub(super) fn acquire() -> Result<Self, String> {
        WORKERS.fetch_update(Ordering::Relaxed, Ordering::Relaxed, |count| {
            (count < 8).then_some(count + 1)
        }).map(|_| Self).map_err(|_| "All action workers are busy".to_owned())
    }
}

impl Drop for WorkerSlot {
    fn drop(&mut self) {
        WORKERS.fetch_sub(1, Ordering::Relaxed);
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Action {
    pub(super) executable: String,
    pub(super) args: Vec<String>,
}

impl Action {
    fn valid(&self) -> bool {
        let path = self.executable.as_bytes();
        path.len() > 3 && path[0].is_ascii_alphabetic() && path[1] == b':'
            && matches!(path[2], b'/' | b'\\')
            && self.executable[3..].split(['\\', '/']).all(|part| {
                !part.is_empty() && !part.ends_with([' ', '.'])
                    && !part.contains(['"', ':', '*', '?', '<', '>', '|'])
                    && !part.chars().any(char::is_control)
            })
            && self.executable.to_ascii_lowercase().ends_with(".exe")
            && !matches!(self.executable.rsplit(['/', '\\']).next().unwrap_or("").to_ascii_lowercase().as_str(),
                "cmd.exe" | "powershell.exe" | "pwsh.exe" | "sh.exe" | "bash.exe" | "wsl.exe")
            && self.args.iter().all(|arg| !arg.contains('\0'))
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Policy {
    tier_b: bool,
    #[serde(default = "enabled")]
    node_enabled: bool,
    allowlist: Vec<Action>,
}

fn enabled() -> bool { true }

fn policy(path: &Path) -> Option<Policy> {
    let mut bytes = Vec::new();
    File::open(path).ok()?.take(1_048_577).read_to_end(&mut bytes).ok()?;
    if bytes.len() > 1_048_576 { return None; }
    let policy: Policy = serde_json::from_slice(&bytes).ok()?;
    (policy.node_enabled && policy.tier_b && !policy.allowlist.is_empty()
        && policy.allowlist.iter().all(Action::valid)).then_some(policy)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct RunRequest {
    command: Vec<String>,
    timeout_ms: Option<u32>,
    raw_command: Option<String>,
    system_run_plan: Option<ApprovalPlan>,
    agent_id: Option<String>,
    session_key: Option<String>,
    #[serde(rename = "runId")]
    _run_id: Option<String>,
    #[serde(rename = "approved")]
    _approved: Option<bool>,
    #[serde(rename = "suppressNotifyOnExit")]
    _suppress_notify: Option<bool>,
    approval_decision: Option<String>,
    approval_source: Option<String>,
    needs_screen_recording: Option<bool>,
    #[serde(rename = "env")]
    _env: Option<()>,
    #[serde(rename = "cwd")]
    _cwd: Option<()>,
    #[serde(rename = "executionContext")]
    _execution_context: Option<()>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct ApprovalPlan {
    argv: Vec<String>,
    command_text: String,
    command_preview: Option<String>,
    agent_id: Option<String>,
    session_key: Option<String>,
    #[serde(rename = "cwd")]
    _cwd: Option<()>,
}

fn display_command(argv: &[String]) -> String {
    argv.iter().map(|arg| {
        if arg.is_empty() || arg.chars().any(|ch| {
            ch == '"' || ch == '\u{feff}' || (ch.is_whitespace() && ch != '\u{0085}')
        }) {
            format!("\"{}\"", arg.replace('"', "\\\""))
        } else {
            arg.clone()
        }
    }).collect::<Vec<_>>().join(" ")
}

impl RunRequest {
    fn valid_metadata(&self, text: &str) -> bool {
        self.timeout_ms != Some(0) && self.needs_screen_recording != Some(true)
            && matches!(self.approval_decision.as_deref(), None | Some("allow-once" | "allow-always"))
            && matches!(self.approval_source.as_deref(), None | Some("ask-fallback" | "auto-review"))
            && self.raw_command.as_deref().is_none_or(|preview| preview == text)
            && self.system_run_plan.as_ref().is_none_or(|plan| {
                plan.argv == self.command && plan.command_text == text
                    && plan.command_preview.as_deref().is_none_or(|preview| preview == text)
                    && plan.agent_id == self.agent_id && plan.session_key == self.session_key
            })
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct WhichRequest {
    bins: Vec<String>,
}

fn error(code: &str, message: &str) -> Value {
    json!({"error": {"code": code, "message": message}})
}

fn dispatch(path: &Path, command: &str, params: &str, started: Instant, budget: Duration) -> Value {
    let denied = || error("PERMISSION_DENIED", "No matching local Tier B permission");
    let invalid = || error("INVALID_ARGS", "Invalid structured action parameters");
    if params.len() > 131_072 { return invalid(); }
    let Some(policy) = policy(path) else { return denied(); };
    if command == "system.which" {
        let Ok(request) = serde_json::from_str::<WhichRequest>(params) else { return invalid(); };
        if request.bins.is_empty() || request.bins.len() > 128 { return invalid(); }
        let mut bins = serde_json::Map::new();
        for name in request.bins {
            if started.elapsed() >= budget { return error("TIMEOUT", "Action deadline exceeded"); }
            let found = policy.allowlist.iter().find(|action| {
                let path = Path::new(&action.executable);
                (name == action.executable || [path.file_name(), path.file_stem()].into_iter()
                    .flatten().any(|part| part.eq_ignore_ascii_case(&name)))
                    && path.is_file()
            });
            if let Some(action) = found { bins.insert(name, json!(action.executable)); }
        }
        return json!({"payload": {"bins": bins}});
    }
    if !matches!(command, "system.run" | "system.run.prepare") {
        return error("UNSUPPORTED_COMMAND", "Unknown action");
    }
    let Ok(request) = serde_json::from_str::<RunRequest>(params) else { return invalid(); };
    let Some((executable, args)) = request.command.split_first() else { return invalid(); };
    let text = display_command(&request.command);
    if !request.valid_metadata(&text) { return invalid(); }
    let Some(action) = policy.allowlist.iter().find(|action| {
        &action.executable == executable && action.args == args
    }) else { return denied(); };
    if command == "system.run.prepare" {
        return json!({"payload": {"plan": {
            "argv": request.command, "cwd": null, "commandText": text, "commandPreview": null,
            "agentId": request.agent_id, "sessionKey": request.session_key
        }}});
    }
    let limit = Duration::from_millis(request.timeout_ms.unwrap_or(30_000).clamp(1, 30_000).into());
    match super::action_process::run(action, started, budget.min(limit)) {
        Ok(payload) => json!({"payload": payload}),
        Err(cause) => error("EXECUTION_FAILED", &cause.to_string()),
    }
}

pub(super) fn invoke(path: &Path, command: &str, params: &str, started: Instant, budget: Duration) -> String {
    dispatch(path, command, params, started, budget).to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn durable_policy_is_required_for_every_operation() {
        let dir = std::env::temp_dir().join(format!("openclaw-policy-{}-{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        std::fs::create_dir(&dir).unwrap();
        let config = dir.join("config.json");
        let exe = std::env::current_exe().unwrap().to_string_lossy().into_owned();
        let args = ["a b", "", "fixed"];
        let argv = json!([exe, args[0], args[1], args[2]]);
        let request = json!({"command": argv, "cwd":null, "agentId":"agent", "sessionKey":"session"});
        let call = |cmd: &str, params: &Value| dispatch(&config, cmd, &params.to_string(), Instant::now(), Duration::from_secs(1));
        let prepare = |params: &Value| call("system.run.prepare", params);
        let allow = json!({"tierB":true, "allowlist":[{"executable":exe,"args":args}]});
        assert_eq!(prepare(&request)["error"]["code"], "PERMISSION_DENIED");
        std::fs::write(&config, allow.to_string()).unwrap();
        let plan = prepare(&request)["payload"]["plan"].clone();
        assert_eq!(plan["argv"], argv);
        assert_eq!(plan["agentId"], "agent");
        assert_eq!(plan["sessionKey"], "session");
        assert_eq!(plan["commandText"], display_command(&serde_json::from_value::<Vec<String>>(argv.clone()).unwrap()));
        assert!(plan.get("cwd").unwrap().is_null());
        let mut bound = request.clone();
        bound["systemRunPlan"] = plan.clone();
        bound["rawCommand"] = plan["commandText"].clone();
        bound["approved"] = json!(true);
        bound["runId"] = json!("run");
        assert_eq!(prepare(&bound)["payload"]["plan"], plan);
        for (field, value) in [("argv", json!([])), ("commandText", json!("")), ("cwd",json!("override")),
            ("sessionKey", json!("different")), ("agentId", json!("different"))] {
            let mut mismatch = bound.clone();
            mismatch["systemRunPlan"][field] = value;
            assert_eq!(call("system.run", &mismatch)["error"]["code"], "INVALID_ARGS");
        }
        assert_eq!(call("system.which", &json!({"bins":[exe, "unconfigured"]}))["payload"]["bins"],
            json!({(exe.clone()):exe}));
        for change in [json!([exe]), json!([exe, "a b", "fixed", ""]), json!(["tool.exe", "a b", "", "fixed"])] {
            assert_eq!(call("system.run", &json!({"command":change,"approved":true}))["error"]["code"], "PERMISSION_DENIED");
        }
        for field in ["argv", "command", "rawCommand", "cwd", "env", "executionContext", "approved"] {
            let mut extra = request.clone();
            extra[field] = json!("unused");
            assert_eq!(call("system.run", &extra)["error"]["code"], "INVALID_ARGS");
        }
        let fixture_args = ["--exact", "action_process::tests::quotes_crt_arguments_without_losing_boundaries"];
        let mut fixture_request = json!({"command":[exe, fixture_args[0], fixture_args[1]]});
        std::fs::write(&config, json!({"tierB":true,"allowlist":[{"executable":exe,"args":fixture_args}]}).to_string()).unwrap();
        fixture_request["systemRunPlan"] = prepare(&fixture_request)["payload"]["plan"].clone();
        let result = dispatch(&config, "system.run", &fixture_request.to_string(), Instant::now(), Duration::from_secs(5));
        assert_eq!(result["payload"]["success"], true);
        assert_eq!(result["payload"]["exitCode"], 0);
        assert_eq!(result["payload"]["timedOut"], false);
        assert!(result["payload"]["stdout"].as_str().unwrap().contains("test result: ok"));
        assert!(result["payload"]["stderr"].is_string());
        for invalid in [json!({}), json!({"tierB":"true","allowlist":[]}),
            json!({"tierB":true,"allowlist":[]}), json!({"tierB":true,"allowlist":["tool"]}),
            json!({"tierB":true,"allowlist":[{"executable":"relative.exe","args":[]}]}),
            json!({"tierB":false,"allowlist":allow["allowlist"]}),
            json!({"tierB":true,"nodeEnabled":false,"allowlist":allow["allowlist"]})] {
            std::fs::write(&config, invalid.to_string()).unwrap();
            assert_eq!(call("system.run", &request)["error"]["code"], "PERMISSION_DENIED");
            assert_eq!(call("system.which", &json!({"bins":[exe]}))["error"]["code"], "PERMISSION_DENIED");
        }
        std::fs::remove_file(config).unwrap();
        std::fs::remove_dir(dir).unwrap();
    }
}
