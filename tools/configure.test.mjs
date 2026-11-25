import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

test("configure replaces wildcard and stale network grants with only the active host", (context) => {
  const root = mkdtempSync(path.join(tmpdir(), "openclaw-pin-"));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const tooling = path.join(root, "tools");
  const profile = path.join(root, "OpenClawTray");
  mkdirSync(tooling);
  mkdirSync(profile);
  const script = path.join(tooling, "configure.ts");
  copyFileSync(new URL("./configure.ts", import.meta.url), script);
  const config = path.join(root, "nsh.json");
  writeFileSync(config, JSON.stringify({ capabilities: { clipboard: true, network: { hosts: ["*", "old.example"] } } }));
  writeFileSync(path.join(profile, "gateways.json"), JSON.stringify({
    activeId: "active",
    gateways: [{ id: "active", url: "wss://active.example:18789/chat" }],
  }));

  execFileSync(process.execPath, [script], { env: { ...process.env, APPDATA: root } });
  assert.deepEqual(JSON.parse(readFileSync(config, "utf8")).capabilities, {
    clipboard: true,
    network: { hosts: ["active.example"] },
  });
});
