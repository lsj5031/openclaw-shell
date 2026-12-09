use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::BTreeMap;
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

#[derive(Deserialize, Clone)]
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
    #[serde(default)]
    tier_b: bool,
    #[serde(default = "enabled")]
    node_enabled: bool,
    #[serde(default)]
    allow_all_commands: bool,
    /// A separate opt-in. All-commands mode refuses raw shells without it.
    #[serde(default)]
    allow_shell_interpreters: bool,
    #[serde(default)]
    allowlist: Vec<Action>,
}

const SHELL_PROGRAMS: [&str; 6] = ["cmd", "powershell", "pwsh", "sh", "bash", "wsl"];

/// True for a shell interpreter, with or without `.exe`, bare name or path.
fn is_shell_program(program: &str) -> bool {
    let name = program.rsplit(['\\', '/']).next().unwrap_or(program).to_ascii_lowercase();
    let stem = name.strip_suffix(".exe").unwrap_or(name.as_str());
    SHELL_PROGRAMS.contains(&stem)
}

fn enabled() -> bool { true }

fn policy(path: &Path) -> Option<Policy> {
    let mut bytes = Vec::new();
    File::open(path).ok()?.take(1_048_577).read_to_end(&mut bytes).ok()?;
    if bytes.len() > 1_048_576 { return None; }
    let policy: Policy = serde_json::from_slice(&bytes).ok()?;
    let allow_all = policy.allow_all_commands;
    (policy.node_enabled && (allow_all || (policy.tier_b && !policy.allowlist.is_empty()
        && policy.allowlist.iter().all(Action::valid)))).then_some(policy)
}

#[derive(Deserialize, Default)]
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
    env: Option<RoutingEnv>,
    cwd: Option<String>,
    #[serde(rename = "executionContext")]
    execution_context: Option<()>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct PrepareRequest {
    command: Vec<String>,
    raw_command: Option<String>,
    cwd: Option<String>,
    env: Option<RoutingEnv>,
    execution_context: Option<()>,
    agent_id: Option<String>,
    session_key: Option<String>,
    #[serde(default)]
    security: ExecSecurity,
    #[serde(default)]
    ask: ExecAsk,
    #[serde(default)]
    strict_inline_eval: bool,
}

#[derive(Default, Deserialize, serde::Serialize, PartialOrd, Ord, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum ExecSecurity { Deny, Allowlist, #[default] Full }

#[derive(Default, Deserialize, serde::Serialize, PartialOrd, Ord, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
enum ExecAsk { #[default] Off, OnMiss, Always }

pub(super) const ROUTING_NAMES: [&str; 2] = ["OPENCLAW_CHANNEL_CONTEXT", "OPENCLAW_SUBAGENT_EXEC"];

#[derive(Deserialize)]
#[serde(try_from = "BTreeMap<String, String>")]
pub(super) struct RoutingEnv(BTreeMap<String, String>);

impl RoutingEnv {
    pub(super) fn entries(&self) -> &BTreeMap<String, String> { &self.0 }
}

impl TryFrom<BTreeMap<String, String>> for RoutingEnv {
    type Error = &'static str;

    fn try_from(mut vars: BTreeMap<String, String>) -> Result<Self, Self::Error> {
        for (name, value) in &mut vars {
            match name.as_str() {
                "OPENCLAW_SUBAGENT_EXEC" if value == "1" => {}
                "OPENCLAW_CHANNEL_CONTEXT" => {
                    let context: BTreeMap<String, Value> = serde_json::from_str(value).map_err(|_| "Invalid channel context")?;
                    if context.is_empty() { return Err("Empty channel context"); }
                    for (key, target) in &context {
                        let id = target.get("id").and_then(Value::as_str).ok_or("Missing routing id")?;
                        if !matches!(key.as_str(), "sender" | "chat") || target.as_object().is_none_or(|obj| obj.len() != 1)
                            || id.trim().is_empty() || id.chars().any(char::is_control) {
                            return Err("Invalid routing identity");
                        }
                    }
                    *value = serde_json::to_string(&context).map_err(|_| "Invalid channel context")?;
                }
                _ => return Err("Unsupported routing environment"),
            }
        }
        Ok(Self(vars))
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct ApprovalPlan {
    argv: Vec<String>,
    command_text: String,
    command_preview: Option<String>,
    agent_id: Option<String>,
    session_key: Option<String>,
    cwd: Option<String>,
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

fn valid_command(argv: &[String]) -> bool {
    !argv.is_empty() && argv.len() <= 128 && !argv[0].trim().is_empty()
        && argv.iter().all(|arg| arg.len() <= 32_767 && !arg.contains('\0'))
        && argv.iter().map(String::len).sum::<usize>() <= 131_072
}

fn resolve_executable(name: &str) -> Option<String> {
    let path = Path::new(name);
    if path.is_absolute() || name.contains(['\\', '/']) {
        return path.is_file().then(|| name.to_owned());
    }
    let file = if name.to_ascii_lowercase().ends_with(".exe") {
        name.to_owned()
    } else {
        format!("{name}.exe")
    };
    let paths = std::env::var_os("PATH")?;
    std::env::split_paths(&paths).map(|dir| dir.join(&file))
        .find(|candidate| candidate.is_file())
        .map(|candidate| candidate.to_string_lossy().into_owned())
}

impl RunRequest {
    fn shell_preview(&self, allow_all: bool) -> Option<&str> {
        match self.command.as_slice() {
            [shell, disable_autorun, quoting, execute, payload]
                if allow_all && shell.eq_ignore_ascii_case("cmd.exe") &&
                    disable_autorun == "/d" && quoting == "/s" && execute == "/c" => Some(payload),
            _ => None,
        }
    }

    fn valid_metadata(&self, text: &str, allow_all: bool) -> bool {
        let preview = self.shell_preview(allow_all);
        let metadata = self.timeout_ms != Some(0) && self.needs_screen_recording != Some(true)
            && matches!(self.approval_decision.as_deref(), None | Some("allow-once" | "allow-always"))
            && matches!(self.approval_source.as_deref(), None | Some("ask-fallback" | "auto-review"))
            && self.raw_command.as_deref().is_none_or(|raw| raw == text || Some(raw) == preview);
        if !metadata { return false; }
        if allow_all {
            if self.cwd.as_deref().is_some_and(|cwd| cwd.trim().is_empty() || cwd.contains('\0')) {
                return false;
            }
        } else if self.cwd.is_some() || self.env.is_some() || self.execution_context.is_some() {
            return false;
        }
        self.system_run_plan.as_ref().is_none_or(|plan| {
            plan.argv == self.command
                && plan.command_text == text
                && plan.command_preview.as_deref().is_none_or(|value| value == text || Some(value) == preview)
                && plan.cwd == self.cwd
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
            if policy.allow_all_commands {
                if let Some(path) = resolve_executable(&name) { bins.insert(name, json!(path)); }
                continue;
            }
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
    let (request, exec_policy) = if command == "system.run.prepare" {
        let Ok(prepare) = serde_json::from_str::<PrepareRequest>(params) else { return invalid(); };
        if prepare.security == ExecSecurity::Deny { return denied(); }
        let local_security = if policy.allow_all_commands { ExecSecurity::Full } else { ExecSecurity::Allowlist };
        let local_ask = if prepare.strict_inline_eval { ExecAsk::Always }
            else if policy.allow_all_commands { ExecAsk::Off } else { ExecAsk::OnMiss };
        let effective = json!({"security": prepare.security.min(local_security), "ask": prepare.ask.max(local_ask)});
        (RunRequest {
            command: prepare.command, raw_command: prepare.raw_command, cwd: prepare.cwd,
            env: prepare.env, execution_context: prepare.execution_context,
            agent_id: prepare.agent_id, session_key: prepare.session_key, ..Default::default()
        }, Some(effective))
    } else {
        let Ok(run) = serde_json::from_str::<RunRequest>(params) else { return invalid(); };
        (run, None)
    };
    let Some((executable, args)) = request.command.split_first() else { return invalid(); };
    let text = display_command(&request.command);
    if !request.valid_metadata(&text, policy.allow_all_commands) { return invalid(); }
    let action = if policy.allow_all_commands {
        if !valid_command(&request.command) { return invalid(); }
        // Checked before PATH lookup, so an unknown shell is denied, not "not found".
        if !policy.allow_shell_interpreters && is_shell_program(executable) {
            return error("PERMISSION_DENIED",
                "Raw shell interpreters are off. Enable allowShellInterpreters to run cmd, powershell or wsl.");
        }
        let Some(resolved) = resolve_executable(executable) else {
            return error("NOT_FOUND", "The executable was not found on PATH");
        };
        if is_shell_program(&resolved) && !policy.allow_shell_interpreters {
            return error("PERMISSION_DENIED",
                "Raw shell interpreters are off. Enable allowShellInterpreters to run cmd, powershell or wsl.");
        }
        Action { executable: resolved, args: args.to_vec() }
    } else {
        let Some(action) = policy.allowlist.iter().find(|action| {
            &action.executable == executable && action.args == args
        }) else { return denied(); };
        action.clone()
    };
    if let Some(exec_policy) = exec_policy {
        return json!({"payload": {"execPolicy": exec_policy,
          "allowAlwaysCoverage": {"complete": false, "patterns": []}, "plan": {
            "argv": request.command, "cwd": request.cwd, "commandText": text,
            "commandPreview": request.shell_preview(policy.allow_all_commands),
            "agentId": request.agent_id, "sessionKey": request.session_key
        }}});
    }
    let limit = Duration::from_millis(request.timeout_ms.unwrap_or(30_000).clamp(1, 30_000).into());
    match super::action_process::run(&action, request.cwd.as_deref(), request.env.as_ref(), started, budget.min(limit)) {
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
    fn stock_hostname_prepare_roundtrips_under_explicit_local_policy() {
        let config = std::env::temp_dir().join(format!("openclaw-prepare-{}-{}.json", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let call = |command: &str, params: &Value| dispatch(&config, command, &params.to_string(),
            Instant::now(), Duration::from_secs(5));
        let prepare = |params: &Value| call("system.run.prepare", params);
        let request = json!({"command":["cmd.exe","/d","/s","/c","hostname"], "rawCommand":"hostname",
            "env":{"OPENCLAW_CHANNEL_CONTEXT":r#"{"sender":{"id":"alice"},"chat":{"id":"room:雪"}}"#, "OPENCLAW_SUBAGENT_EXEC":"1"},
            "cwd":std::env::temp_dir(), "agentId":"agent", "sessionKey":"session", "security":"full", "ask":"off"});
        assert_eq!(prepare(&request)["error"]["code"], "PERMISSION_DENIED");
        // The stock Windows exec client wraps the command in cmd.exe. All-commands
        // mode now refuses that wrapper unless the user turns shell interpreters on.
        std::fs::write(&config, r#"{"allowAllCommands":true}"#).unwrap();
        assert_eq!(prepare(&request)["error"]["code"], "PERMISSION_DENIED");
        assert!(prepare(&request)["error"]["message"].as_str().unwrap().contains("allowShellInterpreters"));
        std::fs::write(&config, r#"{"allowAllCommands":true,"allowShellInterpreters":true}"#).unwrap();
        let prepared = prepare(&request);
        let plan = &prepared["payload"]["plan"];
        assert_eq!(prepared["payload"]["execPolicy"], json!({"security":"full","ask":"off"}));
        assert_eq!(prepared["payload"]["allowAlwaysCoverage"], json!({"complete":false,"patterns":[]}));
        assert_eq!(plan, &json!({"argv":request["command"], "cwd":request["cwd"], "agentId":"agent",
            "sessionKey":"session", "commandText":"cmd.exe /d /s /c hostname", "commandPreview":"hostname"}));
        for (field, value, code) in [("security", json!("deny"), "PERMISSION_DENIED"),
            ("ask", Value::Null, "INVALID_ARGS"), ("strictInlineEval", json!("true"), "INVALID_ARGS"),
            ("approved", json!(true), "INVALID_ARGS"), ("rawCommand", json!("unrelated"), "INVALID_ARGS")] {
            let mut invalid = request.clone();
            invalid[field] = value;
            assert_eq!(prepare(&invalid)["error"]["code"], code);
        }
        let mut stricter = request.clone();
        stricter["security"] = json!("allowlist");
        stricter["ask"] = json!("on-miss");
        assert_eq!(prepare(&stricter)["payload"]["execPolicy"], json!({"security":"allowlist","ask":"on-miss"}));
        stricter["strictInlineEval"] = json!(true);
        assert_eq!(prepare(&stricter)["payload"]["execPolicy"]["ask"], "always");
        let run = json!({"command":plan["argv"], "rawCommand":plan["commandText"], "systemRunPlan":plan,
            "cwd":plan["cwd"], "agentId":plan["agentId"], "sessionKey":plan["sessionKey"], "runId":"test","env":request["env"]});
        for env in [json!({"PATH":"override","OPENCLAW_SUBAGENT_EXEC":"1"}), json!({"OPENCLAW_SUBAGENT_EXEC":"0"}),
            json!({"OPENCLAW_CHANNEL_CONTEXT":r#"{"chat":{"id":"\u0000"}}"#}),
            json!({"OPENCLAW_CHANNEL_CONTEXT":r#"{"sender":{"id":"user","extra":true}}"#})] {
            for (method, mut params) in [("system.run.prepare", request.clone()), ("system.run", run.clone())] {
                params["env"] = env.clone();
                assert_eq!(call(method, &params)["error"]["code"], "INVALID_ARGS");
            }
        }
        let result = call("system.run", &run);
        assert_eq!(result["payload"]["exitCode"], 0, "{result}");
        assert!(!result["payload"]["stdout"].as_str().unwrap().trim().is_empty());
        let mut changed = run.clone();
        changed["cwd"] = Value::Null;
        assert_eq!(call("system.run", &changed)["error"]["code"], "INVALID_ARGS");
        std::fs::write(&config, r#"{"allowAllCommands":false}"#).unwrap();
        assert_eq!(call("system.run", &run)["error"]["code"], "PERMISSION_DENIED");
        // The separate setting cannot reopen shells on its own.
        std::fs::write(&config, r#"{"allowAllCommands":true,"allowShellInterpreters":false}"#).unwrap();
        assert_eq!(call("system.run", &run)["error"]["code"], "PERMISSION_DENIED");
        std::fs::remove_file(config).unwrap();
    }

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
        assert_eq!(prepare(&bound)["error"]["code"], "INVALID_ARGS");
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
        std::fs::write(&config, json!({"allowAllCommands": true}).to_string()).unwrap();
        assert_eq!(prepare(&request)["payload"]["plan"]["argv"], argv);
        let yolo = dispatch(&config, "system.run", &json!({"command": [exe, "--list"]}).to_string(),
            Instant::now(), Duration::from_secs(5));
        assert_eq!(yolo["payload"]["success"], true);
        assert_eq!(yolo["payload"]["exitCode"], 0);
        // All-commands mode still refuses a raw shell until the user opts in.
        for shell in ["powershell.exe", "cmd.exe", "C:\\Windows\\System32\\cmd.exe", "pwsh"] {
            let denied = json!({"command": [shell, "-NoProfile", "-Command", "echo shell"]});
            assert_eq!(prepare(&denied)["error"]["code"], "PERMISSION_DENIED", "{shell}");
            assert_eq!(call("system.run", &denied)["error"]["code"], "PERMISSION_DENIED", "{shell}");
            assert_eq!(call("system.run", &json!({"command": [shell]}) )["error"]["code"], "PERMISSION_DENIED");
        }
        std::fs::write(&config,
            json!({"allowAllCommands": true, "allowShellInterpreters": true}).to_string()).unwrap();
        let exec = json!({"command": ["powershell.exe", "-NoProfile", "-Command", "(Get-Location).Path"],
            "cwd": "C:\\Windows", "agentId": "agent", "sessionKey": "session"});
        let prepared = prepare(&exec);
        assert_eq!(prepared["payload"]["plan"]["cwd"], "C:\\Windows");
        let ran = dispatch(&config, "system.run", &json!({"command": ["powershell.exe", "-NoProfile", "-Command", "(Get-Location).Path"],
            "rawCommand": prepared["payload"]["plan"]["commandText"], "cwd": "C:\\Windows", "agentId": "agent", "sessionKey": "session",
            "systemRunPlan": prepared["payload"]["plan"]}).to_string(), Instant::now(), Duration::from_secs(5));
        assert_eq!(ran["payload"]["exitCode"], 0, "run failed: {ran}");
        assert!(ran["payload"]["stdout"].as_str().unwrap().to_lowercase().contains("c:\\windows"));
        assert!(call("system.which", &json!({"bins": ["cmd"]}))["payload"]["bins"]["cmd"].is_string());
        std::fs::remove_file(config).unwrap();
        std::fs::remove_dir(dir).unwrap();
    }
}
