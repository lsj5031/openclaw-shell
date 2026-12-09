import assert from "node:assert/strict";
import test from "node:test";
import { actionPermission } from "../lib/gateway/protocol.ts";

const action = { executable: String.raw`C:\Local Tools\status.exe`, args: ["summary", "", "two words"] };
const options = { tierB: true, allowlist: [action] };
const argv = [action.executable, ...action.args];

test("run and prepare require the same exact structured action", () => {
  for (const command of ["system.run", "system.run.prepare"]) {
    const check = params => actionPermission(options, command, params);
    assert.equal(check({ command: argv }), null);
    for (const other of [argv.slice(0, -1), [...argv, ""], [action.executable, "", "summary", "two words"], ["status.exe", ...action.args]]) {
      assert.equal(check(command === "system.run" ? { command: other, approved: true } : { command: other }), "PERMISSION_DENIED");
    }
    for (const field of ["argv", "cwd", "rawCommand", "command", "env", "executionContext"]) {
      assert.equal(check({ command: argv, [field]: "unused" }), "INVALID_ARGS");
    }
    assert.equal(check({ command: [42] }), "INVALID_ARGS");
  }
});

test("tagged prepare plan is bound to the direct command and session", () => {
  const commandText = String.raw`"C:\Local Tools\status.exe" summary "" "two words"`;
  const plan = { argv, commandText, commandPreview: null, cwd: null, agentId: "agent", sessionKey: "session" };
  const params = { command: argv, rawCommand: commandText, cwd: null, agentId: "agent", sessionKey: "session",
    runId: "run", approved: true, approvalDecision: "allow-once", suppressNotifyOnExit: true, systemRunPlan: plan };
  const check = value => actionPermission(options, "system.run", value);
  assert.equal(check(params), null);
  for (const mismatch of [{ argv: [] }, { commandText: " " }, { commandPreview: "different" },
    { cwd: "override" }, { agentId: "other" }, { sessionKey: "other" }]) {
    assert.equal(check({ ...params, systemRunPlan: { ...plan, ...mismatch } }), "INVALID_ARGS");
  }
  for (const override of [{ env: {} }, { executionContext: {} }, { approved: "true" }, { runId: [] }]) {
    assert.equal(check({ ...params, ...override }), "INVALID_ARGS");
  }
});

test("allow-all accepts a structured command without a prior allowlist", () => {
  const yolo = { tierB: false, allowlist: [], allowAllCommands: true };
  for (const command of ["system.run", "system.run.prepare"]) {
    assert.equal(actionPermission(yolo, command, { command: ["C:\\Tools\\status.exe", "summary"] }), null);
  }
  assert.equal(actionPermission(yolo, "system.which", { bins: ["cmd"] }), null);
  for (const bad of [{ command: [] }, { command: ["", "x"] }, { command: ["a", 1] }, { command: ["a\0b"] }]) {
    assert.equal(actionPermission(yolo, "system.run", bad), "INVALID_ARGS");
  }
});

test("stock Windows prepare and its bound run require the local grant", () => {
  const yolo = { tierB: false, allowlist: [], allowAllCommands: true, allowShellInterpreters: true };
  const command = ["cmd.exe", "/d", "/s", "/c", "hostname"];
  const context = { cwd: String.raw`C:\Windows`, agentId: "agent", sessionKey: "session" };
  const env = { OPENCLAW_CHANNEL_CONTEXT: JSON.stringify({ sender: { id: "alice" }, chat: { id: "room" } }),
    OPENCLAW_SUBAGENT_EXEC: "1" };
  const prepare = { command, rawCommand: "hostname", ...context, env, security: "full", ask: "off" };
  const check = params => actionPermission(yolo, "system.run.prepare", params);
  assert.equal(check(prepare), null);
  assert.equal(check({ ...prepare, security: "allowlist", ask: "always", strictInlineEval: true }), null);
  assert.equal(check({ ...prepare, security: "deny" }), "PERMISSION_DENIED");
  for (const extra of [{ security: null }, { ask: "never" }, { strictInlineEval: 1 }, { approved: true },
    { rawCommand: "unrelated" }, { env: { FOO: "unused" } }, { executionContext: {} }]) {
    assert.equal(check({ ...prepare, ...extra }), "INVALID_ARGS");
  }
  assert.equal(actionPermission({ ...yolo, allowAllCommands: false }, "system.run.prepare", prepare), "PERMISSION_DENIED");
  const plan = { argv: command, commandText: command.join(" "), commandPreview: "hostname", ...context };
  const run = { command, rawCommand: plan.commandText, systemRunPlan: plan, ...context, env };
  assert.equal(actionPermission(yolo, "system.run", run), null);
  for (const field of ["turnSourceChannel", "turnSourceTo", "turnSourceAccountId", "turnSourceThreadId"]) {
    assert.equal(actionPermission(yolo, "system.run", { ...run, [field]: "chat-origin" }), "INVALID_ARGS");
  }
  for (const extra of [{ ask: "off" }, { security: "full" }, { strictInlineEval: false }, { cwd: "elsewhere" },
    { systemRunPlan: { ...plan, commandPreview: "unrelated" } }]) {
    assert.equal(actionPermission(yolo, "system.run", { ...run, ...extra }), "INVALID_ARGS");
  }
});

test("only explicit allow-all accepts the two validated stock routing hints", () => {
  const yolo = { allowAllCommands: true };
  const channel = value => ({ OPENCLAW_CHANNEL_CONTEXT: JSON.stringify(value) });
  for (const method of ["system.run.prepare", "system.run"]) {
    for (const env of [channel({ chat: { id: "room:雪" } }), channel({ sender: { id: "sender" } }),
      { OPENCLAW_SUBAGENT_EXEC: "1" }]) {
      assert.equal(actionPermission(yolo, method, { command: argv, env }), null);
      assert.equal(actionPermission(options, method, { command: argv, env }), "INVALID_ARGS");
    }
    for (const env of [{ OPENCLAW_CLI: "1" }, { PATH: "override", OPENCLAW_SUBAGENT_EXEC: "1" },
      { openclaw_subagent_exec: "1" }, { OPENCLAW_SUBAGENT_EXEC: 1 }, { OPENCLAW_SUBAGENT_EXEC: "0" },
      { OPENCLAW_CHANNEL_CONTEXT: "invalid" }, channel({}), channel({ actor: { id: "x" } }),
      channel({ chat: { id: 1 } }), channel({ sender: { id: "a\0b" } }), channel({ sender: { id: " " } }),
      channel({ sender: { id: "x", extra: true } })]) {
      assert.equal(actionPermission(yolo, method, { command: argv, env }), "INVALID_ARGS");
    }
  }
});

test("allow-all refuses a raw shell interpreter unless the user opts in", () => {
  const yolo = { tierB: false, allowlist: [], allowAllCommands: true };
  const shells = ["cmd.exe", "cmd", "powershell.exe", "pwsh", "wsl.exe", "bash.exe",
    String.raw`C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe`, String.raw`C:\WINDOWS\system32\cmd.EXE`];
  for (const command of ["system.run", "system.run.prepare"]) {
    for (const program of shells) {
      assert.equal(actionPermission(yolo, command, { command: [program, "-c", "whoami"] }), "PERMISSION_DENIED", `${command} ${program}`);
    }
    assert.equal(actionPermission({ ...yolo, allowShellInterpreters: true }, command,
      { command: ["cmd.exe", "/c", "exit 0"] }), null);
    assert.equal(actionPermission({ ...yolo, allowShellInterpreters: true }, command,
      { command: ["C:\\Tools\\status.exe", "summary"] }), null);
  }
  // The allowlist path keeps its own rule: a shell is never a valid entry.
  const shellEntry = { tierB: true, allowlist: [{ executable: String.raw`C:\Windows\System32\cmd.exe`, args: [] }] };
  assert.equal(actionPermission(shellEntry, "system.run", { command: [String.raw`C:\Windows\System32\cmd.exe`] }), "PERMISSION_DENIED");
});

test("legacy, malformed, disabled, and empty policy deny all Tier B commands", () => {
  for (const policy of [
    { ...options, tierB: false }, { ...options, tierB: "true" }, { ...options, allowlist: [] },
    { ...options, allowlist: ["status"] }, { ...options, allowlist: [{ executable: "status.exe", args: [] }] },
    { ...options, allowlist: [{ ...action, args: null }] },
  ]) {
    for (const command of ["system.run", "system.run.prepare", "system.which"]) {
      assert.equal(actionPermission(policy, command, { argv }), "PERMISSION_DENIED");
    }
  }
  assert.equal(actionPermission(options, "system.which", { bins: ["status"] }), null);
  assert.equal(actionPermission(options, "system.which", { bins: [], cwd: "" }), "INVALID_ARGS");
  assert.equal(actionPermission(options, "unknown", {}), "UNSUPPORTED_COMMAND");
});
