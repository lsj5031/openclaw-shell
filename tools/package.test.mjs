import assert from "node:assert/strict";
import fs from "node:fs";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { UpgradeRefused, manifest, upgrade, verifyCopy } from "./package.ts";

function workspace(context) {
  const root = mkdtempSync(path.join(tmpdir(), "openclaw-package-"));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const stateDir = path.join(root, "app", "state");
  const backupDir = path.join(root, "backup");
  mkdirSync(path.join(stateDir, "artifacts"), { recursive: true });
  writeFileSync(path.join(stateDir, "identity.json"), '{"PrivateKeyBase64":"seed"}');
  writeFileSync(path.join(stateDir, "gateway.json"), '{"url":"wss://gateway.invalid"}');
  writeFileSync(path.join(stateDir, "config.json"), '{"tokens":{}}');
  writeFileSync(path.join(stateDir, "shell.log"), "one\n");
  writeFileSync(path.join(stateDir, "artifacts", "receipt.pdf"), "%PDF-1.4\n");
  return { root, stateDir, backupDir, appDir: path.dirname(stateDir) };
}

test("a package run rebuilds the folder and keeps every state file", (context) => {
  const { stateDir, backupDir, appDir } = workspace(context);
  const before = manifest(stateDir);
  const result = upgrade({
    stateDir,
    backupDir,
    log: () => {},
    runPackage: () => {
      // nsh package rebuilds the output folder.
      rmSync(appDir, { recursive: true, force: true });
      mkdirSync(appDir, { recursive: true });
      writeFileSync(path.join(appDir, "OpenClaw Shell.exe"), "binary");
      return 0;
    },
  });
  assert.equal(result.status, "kept");
  assert.deepEqual(manifest(stateDir), before);
  assert.equal(readFileSync(path.join(stateDir, "identity.json"), "utf8"), '{"PrivateKeyBase64":"seed"}');
  assert.ok(existsSync(path.join(appDir, "OpenClaw Shell.exe")));
});

test("an unverifiable copy stops the build before it starts", (context) => {
  const { stateDir, backupDir } = workspace(context);
  let built = false;
  assert.throws(
    () => upgrade({
      stateDir,
      backupDir,
      log: () => {},
      copy: () => { throw new UpgradeRefused("the copy does not match"); },
      runPackage: () => { built = true; return 0; },
    }),
    (error) => error instanceof UpgradeRefused && /does not match/.test(error.message),
  );
  assert.equal(built, false);
  assert.equal(readFileSync(path.join(stateDir, "identity.json"), "utf8"), '{"PrivateKeyBase64":"seed"}');
});

test("a shallow copy of the state folder is detected against the source", (context) => {
  const { root, stateDir } = workspace(context);
  const shallow = path.join(root, "shallow");
  mkdirSync(shallow);
  // One file copied, the rest lost: the shape a broken copy leaves behind.
  writeFileSync(path.join(shallow, "identity.json"), readFileSync(path.join(stateDir, "identity.json")));
  assert.throws(() => verifyCopy(stateDir, shallow, manifest(stateDir)), (error) =>
    error instanceof UpgradeRefused && /gateway\.json/.test(error.message));
  assert.ok(existsSync(path.join(stateDir, "gateway.json")));
});

test("a restore that loses a pairing file is reported, not hidden", (context) => {
  const { stateDir, backupDir, appDir } = workspace(context);
  let calls = 0;
  assert.throws(() => upgrade({
    stateDir,
    backupDir,
    log: () => {},
    // The outward copy is honest; the way back writes only the identity.
    copy: (from, to) => {
      const kept = manifest(from);
      fs.rmSync(to, { recursive: true, force: true });
      mkdirSync(to, { recursive: true });
      if (calls++ === 0) fs.cpSync(from, to, { recursive: true });
      else writeFileSync(path.join(to, "identity.json"), readFileSync(path.join(from, "identity.json")));
      return kept;
    },
    runPackage: () => {
      rmSync(appDir, { recursive: true, force: true });
      return 0;
    },
  }), (error) => error instanceof UpgradeRefused && /gateway\.json/.test(error.message));
});

test("a failed build still restores state and reports the failure", (context) => {
  const { stateDir, backupDir, appDir } = workspace(context);
  const before = manifest(stateDir);
  assert.throws(() => upgrade({
    stateDir,
    backupDir,
    log: () => {},
    runPackage: () => {
      rmSync(appDir, { recursive: true, force: true });
      return 1;
    },
  }), /exited with code 1/);
  assert.deepEqual(manifest(stateDir), before);
});

test("no state folder means no backup and a plain build", (context) => {
  const root = mkdtempSync(path.join(tmpdir(), "openclaw-package-"));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  let built = 0;
  const result = upgrade({
    stateDir: path.join(root, "app", "state"),
    backupDir: path.join(root, "backup"),
    log: () => {},
    runPackage: () => { built += 1; return 0; },
  });
  assert.equal(result.status, "none");
  assert.equal(built, 1);
  assert.equal(existsSync(path.join(root, "backup")), false);
});
