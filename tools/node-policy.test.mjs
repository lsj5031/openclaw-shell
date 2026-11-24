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
      assert.equal(check({ command: other, approved: true }), "PERMISSION_DENIED");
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
