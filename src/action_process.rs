use super::actions::{Action, ROUTING_NAMES, RoutingEnv};
use serde_json::{Value, json};
use std::ffi::OsString;
use std::fs::File;
use std::io::{self, Read};
use std::mem::{size_of, size_of_val, zeroed};
use std::os::windows::ffi::OsStrExt;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::ptr::{null, null_mut};
use std::time::{Duration, Instant};
use windows_sys::Win32::Foundation::*;
use windows_sys::Win32::System::{JobObjects::*, Pipes::*, Threading::*};

const OUTPUT_LIMIT: usize = 256 * 1024;

fn checked(result: i32) -> io::Result<()> {
    if result == 0 { Err(io::Error::last_os_error()) } else { Ok(()) }
}

fn job() -> io::Result<OwnedHandle> {
    unsafe {
        let raw = CreateJobObjectW(null(), null());
        if raw.is_null() { return Err(io::Error::last_os_error()); }
        let job = OwnedHandle::from_raw_handle(raw);
        let mut limits: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = zeroed();
        limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        checked(SetInformationJobObject(raw, JobObjectExtendedLimitInformation,
            (&limits as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(),
            size_of_val(&limits) as u32))?;
        Ok(job)
    }
}

fn pipe() -> io::Result<(File, File)> {
    let mut reader = null_mut();
    let mut writer = null_mut();
    unsafe {
        checked(CreatePipe(&mut reader, &mut writer, null(), 0))?;
        Ok((File::from_raw_handle(reader), File::from_raw_handle(writer)))
    }
}

struct Attributes(Vec<usize>);

impl Attributes {
    fn new() -> io::Result<Self> {
        let mut bytes = 0;
        unsafe { InitializeProcThreadAttributeList(null_mut(), 2, 0, &mut bytes); }
        if bytes == 0 { return Err(io::Error::last_os_error()); }
        let mut storage = vec![0usize; bytes.div_ceil(size_of::<usize>())];
        checked(unsafe {
            InitializeProcThreadAttributeList(storage.as_mut_ptr().cast(), 2, 0, &mut bytes)
        })?;
        Ok(Self(storage))
    }

    fn ptr(&mut self) -> LPPROC_THREAD_ATTRIBUTE_LIST { self.0.as_mut_ptr().cast() }
}

impl Drop for Attributes {
    fn drop(&mut self) {
        unsafe { DeleteProcThreadAttributeList(self.ptr()); }
    }
}

fn command_line(action: &Action) -> io::Result<Vec<u16>> {
    let mut line = format!("\"{}\"", action.executable);
    for argument in &action.args {
        line.push_str(" \"");
        let mut slashes = 0;
        for ch in argument.chars() {
            if ch == '\\' {
                slashes += 1;
            } else {
                let count = if ch == '"' { slashes * 2 + 1 } else { slashes };
                line.extend(std::iter::repeat_n('\\', count));
                line.push(ch);
                slashes = 0;
            }
        }
        line.extend(std::iter::repeat_n('\\', slashes * 2));
        line.push('"');
    }
    let wide: Vec<_> = line.encode_utf16().chain([0]).collect();
    if wide.len() > 32_767 {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "Action arguments too long"));
    }
    Ok(wide)
}

fn child_environment(routing: &RoutingEnv, inherited: impl Iterator<Item = (OsString, OsString)>) -> Vec<u16> {
    let mut vars: Vec<_> = inherited.filter(|(name, _)| {
        !ROUTING_NAMES.iter().any(|marker| name.eq_ignore_ascii_case(marker))
    }).collect();
    vars.extend(routing.entries().iter().map(|(name, value)| (OsString::from(name), OsString::from(value))));
    vars.sort_by_cached_key(|(name, _)| name.to_string_lossy().to_uppercase().encode_utf16().collect::<Vec<_>>());
    let mut block = Vec::new();
    for (name, value) in vars {
        block.extend(name.encode_wide());
        block.push(u16::from(b'='));
        block.extend(value.encode_wide());
        block.push(0);
    }
    block.push(0);
    block
}

fn launch(action: &Action, cwd: Option<&str>, routing: Option<&RoutingEnv>, job: &OwnedHandle, deadline: Instant) -> io::Result<(OwnedHandle, File, File)> {
    let executable: Vec<_> = action.executable.encode_utf16().chain([0]).collect();
    let directory: Option<Vec<u16>> = cwd.map(|path| path.encode_utf16().chain([0]).collect());
    let mut line = command_line(action)?;
    let environment = routing.filter(|env| !env.entries().is_empty())
        .map(|env| child_environment(env, std::env::vars_os()));
    let (stdin, input) = pipe()?;
    drop(input);
    let (stdout, out) = pipe()?;
    let (stderr, err) = pipe()?;
    let inherited = [stdin.as_raw_handle(), out.as_raw_handle(), err.as_raw_handle()];
    let jobs = [job.as_raw_handle()];
    let mut attrs = Attributes::new()?;
    unsafe {
        for handle in inherited {
            checked(SetHandleInformation(handle, HANDLE_FLAG_INHERIT, HANDLE_FLAG_INHERIT))?;
        }
        for (attribute, handles) in [
            (PROC_THREAD_ATTRIBUTE_JOB_LIST, jobs.as_slice()),
            (PROC_THREAD_ATTRIBUTE_HANDLE_LIST, inherited.as_slice()),
        ] {
            checked(UpdateProcThreadAttribute(attrs.ptr(), 0, attribute as usize,
                handles.as_ptr().cast(), size_of_val(handles), null_mut(), null()))?;
        }
        let mut startup: STARTUPINFOEXW = zeroed();
        startup.StartupInfo.cb = size_of_val(&startup) as u32;
        startup.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
        [startup.StartupInfo.hStdInput, startup.StartupInfo.hStdOutput, startup.StartupInfo.hStdError] = inherited;
        startup.lpAttributeList = attrs.ptr();
        let mut info = zeroed();
        if Instant::now() >= deadline { return Err(io::ErrorKind::TimedOut.into()); }
        checked(CreateProcessW(executable.as_ptr(), line.as_mut_ptr(), null(), null(), 1,
            EXTENDED_STARTUPINFO_PRESENT | CREATE_NO_WINDOW | CREATE_SUSPENDED | CREATE_UNICODE_ENVIRONMENT,
            environment.as_ref().map_or(null(), |block| block.as_ptr().cast()),
            directory.as_ref().map_or(null(), |path| path.as_ptr()), &startup.StartupInfo, &mut info))?;
        let process = OwnedHandle::from_raw_handle(info.hProcess);
        let thread = OwnedHandle::from_raw_handle(info.hThread);
        if Instant::now() >= deadline { return Err(io::ErrorKind::TimedOut.into()); }
        if ResumeThread(thread.as_raw_handle()) == u32::MAX { return Err(io::Error::last_os_error()); }
        Ok((process, stdout, stderr))
    }
}

fn read_available(pipe: &mut File, output: &mut Vec<u8>, remaining: &mut usize,
                  truncated: &mut bool) -> io::Result<usize> {
    let mut available = 0;
    let result = unsafe { PeekNamedPipe(pipe.as_raw_handle(), null_mut(), 0, null_mut(), &mut available, null_mut()) };
    if result == 0 {
        let error = io::Error::last_os_error();
        if error.raw_os_error() == Some(ERROR_BROKEN_PIPE as i32) { return Ok(0); }
        return Err(error);
    }
    if available == 0 { return Ok(0); }
    let mut chunk = [0; 8192];
    let size = chunk.len().min(available as usize);
    let count = pipe.read(&mut chunk[..size])?;
    let keep = count.min(*remaining);
    output.extend_from_slice(&chunk[..keep]);
    *remaining -= keep;
    *truncated |= keep < count;
    Ok(count)
}

pub(super) fn run(action: &Action, cwd: Option<&str>, routing: Option<&RoutingEnv>, started: Instant, timeout: Duration) -> io::Result<Value> {
    let job = job()?;
    let (child, mut stdout, mut stderr) = launch(action, cwd, routing, &job, started + timeout)?;
    let mut out = Vec::new();
    let mut err = Vec::new();
    let mut remaining = OUTPUT_LIMIT;
    let mut truncated = false;
    let mut collect = || -> io::Result<usize> {
        Ok(read_available(&mut stdout, &mut out, &mut remaining, &mut truncated)?
            + read_available(&mut stderr, &mut err, &mut remaining, &mut truncated)?)
    };
    let code = loop {
        let read = collect()?;
        let wait = if read == 0 { 5 } else { 0 };
        match unsafe { WaitForSingleObject(child.as_raw_handle(), wait) } {
            WAIT_OBJECT_0 => {
                let mut code = 0;
                checked(unsafe { GetExitCodeProcess(child.as_raw_handle(), &mut code) })?;
                break Some(code);
            }
            WAIT_TIMEOUT if started.elapsed() >= timeout => break None,
            WAIT_TIMEOUT => {}
            _ => return Err(io::Error::last_os_error()),
        }
    };
    drop(job);
    let drain_until = (Instant::now() + Duration::from_millis(100)).min(started + timeout);
    while Instant::now() < drain_until && collect()? != 0 {}
    let mut result = json!({"success": code == Some(0), "timedOut": code.is_none(), "error": null,
        "stdout": String::from_utf8_lossy(&out), "stderr": String::from_utf8_lossy(&err),
        "truncated": truncated});
    if let Some(code) = code { result["exitCode"] = json!(code); }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn fixture(name: &str) -> Action {
        Action {
            executable: std::env::current_exe().unwrap().to_string_lossy().into_owned(),
            args: vec!["--ignored".into(), "--exact".into(), format!("action_process::tests::{name}"), "--nocapture".into()],
        }
    }

    #[test]
    #[ignore]
    fn write_output() {
        std::io::stderr().write_all(&vec![b'x'; OUTPUT_LIMIT + 8192]).unwrap();
    }

    #[test]
    #[ignore]
    fn sleep_fixture() {
        std::thread::sleep(Duration::from_secs(15));
    }

    #[test]
    #[ignore]
    fn parent_fixture() {
        let sleeper = fixture("sleep_fixture");
        let child = std::process::Command::new(sleeper.executable).args(sleeper.args).spawn().unwrap();
        println!("child-pid={}", child.id());
        std::io::stdout().flush().unwrap();
        std::thread::sleep(Duration::from_secs(15));
    }

    #[test]
    #[ignore]
    fn read_routing_fixture() {
        let context: Value = serde_json::from_str(&std::env::var("OPENCLAW_CHANNEL_CONTEXT").unwrap()).unwrap();
        assert_eq!(context, json!({"sender":{"id":"alice"},"chat":{"id":"room:雪"}}));
        assert_eq!(std::env::var("OPENCLAW_SUBAGENT_EXEC").unwrap(), "1");
        assert!(std::env::var_os("SystemRoot").is_some());
    }

    #[test]
    fn launches_child_with_validated_routing_environment() {
        let routing: RoutingEnv = serde_json::from_value(json!({"OPENCLAW_SUBAGENT_EXEC":"1",
            "OPENCLAW_CHANNEL_CONTEXT":r#"{"sender":{"id":"alice"},"chat":{"id":"room:雪"}}"#})).unwrap();
        let result = run(&fixture("read_routing_fixture"), None, Some(&routing), Instant::now(), Duration::from_secs(5)).unwrap();
        assert_eq!(result["exitCode"], 0, "{result}");
        assert!(result["stdout"].as_str().unwrap().contains("1 passed"));
    }

    #[test]
    fn routing_block_replaces_both_inherited_markers_case_insensitively() {
        let inherited = [("openclaw_channel_CONTEXT", "stale"), ("OpenClaw_Subagent_Exec", "stale"), ("Path", "本地")];
        let routing: RoutingEnv = serde_json::from_value(json!({"OPENCLAW_SUBAGENT_EXEC":"1"})).unwrap();
        let block = child_environment(&routing, inherited.into_iter().map(|(name, value)| (name.into(), value.into())));
        assert_eq!(String::from_utf16(&block).unwrap(), "OPENCLAW_SUBAGENT_EXEC=1\0Path=本地\0\0");
    }

    #[test]
    fn completes_and_caps_combined_output() {
        let result = run(&fixture("write_output"), None, None, Instant::now(), Duration::from_secs(5)).unwrap();
        assert_eq!(result["success"], true);
        assert_eq!(result["exitCode"], 0);
        assert!(result["error"].is_null());
        assert_eq!(result["truncated"], true);
        assert_eq!(result["stdout"].as_str().unwrap().len() + result["stderr"].as_str().unwrap().len(), OUTPUT_LIMIT);
    }

    #[test]
    fn timeout_closes_job_including_descendant_holding_pipes() {
        let started = Instant::now();
        let result = run(&fixture("parent_fixture"), None, None, started, Duration::from_secs(2)).unwrap();
        assert!(started.elapsed() < Duration::from_secs(5));
        assert_eq!(result["timedOut"], true);
        assert_eq!(result["success"], false);
        assert!(result.get("exitCode").is_none());
        let pid = result["stdout"].as_str().unwrap().lines()
            .find_map(|line| line.strip_prefix("child-pid=")).unwrap().parse().unwrap();
        unsafe {
            let raw = OpenProcess(PROCESS_SYNCHRONIZE, 0, pid);
            if raw.is_null() {
                assert_eq!(io::Error::last_os_error().raw_os_error(), Some(ERROR_INVALID_PARAMETER as i32));
            } else {
                let handle = OwnedHandle::from_raw_handle(raw);
                assert_eq!(WaitForSingleObject(handle.as_raw_handle(), 1000), WAIT_OBJECT_0);
            }
        }
    }

    #[test]
    fn quotes_crt_arguments_without_losing_boundaries() {
        let action = Action { executable: r"C:\Local Tools\sample.exe".into(),
            args: vec!["".into(), "two words".into(), "a\"b".into(), "trail\\".into()] };
        let expected = r#""C:\Local Tools\sample.exe" "" "two words" "a\"b" "trail\\""#;
        assert_eq!(command_line(&action).unwrap(), expected.encode_utf16().chain([0]).collect::<Vec<_>>());
    }
}
