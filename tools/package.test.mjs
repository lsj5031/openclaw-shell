import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { PackageError, installBuild, move, removeInstallerScripts } from "./package.ts";

const exe = "OpenClaw Shell.exe";

function fixture(context) {
  const root = mkdtempSync(path.join(tmpdir(), "openclaw-package-"));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const buildDir = path.join(root, "build", "OpenClaw Shell");
  const installDir = path.join(root, "install", "OpenClaw Shell");
  mkdirSync(path.join(buildDir, "nsh", "assets"), { recursive: true });
  mkdirSync(path.join(installDir, "nsh"), { recursive: true });
  mkdirSync(path.join(installDir, "state"), { recursive: true });
  // The new build.
  writeFileSync(path.join(buildDir, exe), "new exe");
  writeFileSync(path.join(buildDir, "nsh", "app.json"), '{"new":true}');
  writeFileSync(path.join(buildDir, "nsh", "assets", "claw.svg"), "<svg/>");
  // The install: an old build, a pairing, and a file the packager did not make.
  writeFileSync(path.join(installDir, exe), "old exe");
  writeFileSync(path.join(installDir, "nsh", "app.json"), '{"new":false}');
  writeFileSync(path.join(installDir, "state", "identity.json"), '{"PrivateKeyBase64":"seed"}');
  writeFileSync(path.join(installDir, "state", "gateway.json"), '{"url":"wss://gateway.invalid"}');
  writeFileSync(path.join(installDir, "notes.txt"), "mine");
  return { root, buildDir, installDir, backupDir: path.join(root, "backup") };
}

const entries = [exe, "nsh"];

test("a release installs over the app and keeps the pairing", (context) => {
  const { buildDir, installDir, backupDir } = fixture(context);
  const before = readdirSync(installDir).sort();
  const result = installBuild({ buildDir, installDir, entries, backupDir });

  assert.equal(readFileSync(path.join(installDir, exe), "utf8"), "new exe");
  assert.equal(readFileSync(path.join(installDir, "nsh", "app.json"), "utf8"), '{"new":true}');
  assert.equal(readFileSync(path.join(installDir, "nsh", "assets", "claw.svg"), "utf8"), "<svg/>");
  assert.equal(readFileSync(path.join(installDir, "state", "identity.json"), "utf8"), '{"PrivateKeyBase64":"seed"}');
  assert.equal(readFileSync(path.join(installDir, "state", "gateway.json"), "utf8"), '{"url":"wss://gateway.invalid"}');
  assert.equal(readFileSync(path.join(installDir, "notes.txt"), "utf8"), "mine");
  assert.deepEqual(readdirSync(installDir).sort(), before);
  assert.equal(result.exe, path.join(installDir, exe));
  assert.equal(result.bytes, "new exe".length);
});

test("a missing produced file is refused before anything is replaced", (context) => {
  const { buildDir, installDir, backupDir } = fixture(context);
  rmSync(path.join(buildDir, "nsh"), { recursive: true });
  assert.throws(() => installBuild({ buildDir, installDir, entries, backupDir }),
    (error) => error instanceof PackageError && /did not produce nsh/.test(error.message));
  assert.equal(readFileSync(path.join(installDir, exe), "utf8"), "old exe");
});

test("the state folder can never be an installed entry", (context) => {
  const { buildDir, installDir, backupDir } = fixture(context);
  for (const entry of ["state", "../state", "state/identity.json"]) {
    assert.throws(() => installBuild({ buildDir, installDir, entries: [entry], backupDir }),
      (error) => error instanceof PackageError && /refusing the entry/.test(error.message));
  }
  assert.ok(existsSync(path.join(installDir, "state", "identity.json")));
});

test("a copy that fails on the second entry leaves the first entry byte-identical", (context) => {
  const { buildDir, installDir, backupDir } = fixture(context);
  const firstBefore = readFileSync(path.join(installDir, exe));
  let calls = 0;
  assert.throws(() => installBuild({
    buildDir,
    installDir,
    entries,
    backupDir,
    copyEntry: (from, to) => {
      calls += 1;
      // The exe is in place, then the copy of `nsh` fails.
      if (calls === 2) throw new Error("disk full");
      move(from, to);
    },
  }), /disk full/);

  // The first entry is the file it was, byte for byte, and the second one is
  // the old version too, not a half-written copy.
  assert.deepEqual(readFileSync(path.join(installDir, exe)), firstBefore);
  assert.equal(readFileSync(path.join(installDir, "nsh", "app.json"), "utf8"), '{"new":false}');
  assert.equal(readFileSync(path.join(installDir, "state", "identity.json"), "utf8"), '{"PrivateKeyBase64":"seed"}');
  assert.equal(readFileSync(path.join(installDir, "notes.txt"), "utf8"), "mine");
  // No kept copy and no staging debris in the install folder.
  assert.deepEqual(readdirSync(installDir).sort(), [exe, "nsh", "notes.txt", "state"].sort());
});

test("a successful install removes the copies it put aside", (context) => {
  const { buildDir, installDir, backupDir } = fixture(context);
  installBuild({ buildDir, installDir, entries, backupDir });
  // Only the packager's files, the pairing and the user's own file are left.
  assert.deepEqual(readdirSync(installDir).sort(), [exe, "nsh", "notes.txt", "state"].sort());
  assert.deepEqual(readdirSync(path.join(installDir, "nsh")).sort(), ["app.json", "assets"]);
});

test("an install folder without state gets no state folder", (context) => {
  const { root, buildDir, installDir, backupDir } = fixture(context);
  const fresh = path.join(root, "fresh", "OpenClaw Shell");
  mkdirSync(fresh, { recursive: true });
  installBuild({ buildDir, installDir: fresh, entries, backupDir });
  assert.deepEqual(readdirSync(fresh).sort(), [exe, "nsh"].sort());
  assert.equal(existsSync(path.join(fresh, "state")), false);
  assert.equal(readFileSync(path.join(installDir, "state", "identity.json"), "utf8"), '{"PrivateKeyBase64":"seed"}');
});

// The staging folder is a `mkdtemp` under the temp folder. The test points
// `workRoot` at its own folder, so it can see the folder go without naming a
// real path.
function stagingRoot(root) {
  const scratch = path.join(root, "scratch-temp");
  mkdirSync(scratch, { recursive: true });
  return scratch;
}

test("a build that succeeds leaves no staging folder behind", (context) => {
  const { root, buildDir, installDir } = fixture(context);
  const workRoot = stagingRoot(root);
  let stagedDuringBuild = 0;
  installBuild({
    buildDir,
    installDir,
    entries,
    workRoot,
    copyEntry: (from, to) => {
      stagedDuringBuild = Math.max(stagedDuringBuild, readdirSync(workRoot).length);
      move(from, to);
    },
  });
  // It really did stage first, so the empty folder is a cleanup, not a no-op.
  assert.equal(stagedDuringBuild, 1);
  assert.deepEqual(readdirSync(workRoot), []);
});

test("a build that fails leaves no staging folder behind", (context) => {
  const { buildDir, installDir, root } = fixture(context);
  const workRoot = stagingRoot(root);
  let calls = 0;
  assert.throws(() => installBuild({
    buildDir,
    installDir,
    entries,
    workRoot,
    copyEntry: (from, to) => {
      calls += 1;
      if (calls === 2) throw new Error("disk full");
      move(from, to);
    },
  }), /disk full/);
  assert.deepEqual(readdirSync(workRoot), []);
  assert.equal(readFileSync(path.join(installDir, exe), "utf8"), "old exe");
});

test("the output folder keeps no Inno Setup script after packaging", (context) => {
  const root = mkdtempSync(path.join(tmpdir(), "openclaw-package-iss-"));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const out = path.join(root, "dist");
  mkdirSync(path.join(out, "OpenClaw Shell"), { recursive: true });
  writeFileSync(path.join(out, "OpenClaw Shell", exe), "new exe");
  writeFileSync(path.join(out, "OpenClaw Shell.zip"), "zip bytes");
  // What the packager leaves beside the portable package, in both spellings.
  writeFileSync(path.join(out, "OpenClaw Shell.iss"), "[Setup]");
  writeFileSync(path.join(out, "Other Installer.ISS"), "[Setup]");

  assert.deepEqual(removeInstallerScripts(out).sort(), ["OpenClaw Shell.iss", "Other Installer.ISS"].sort());
  assert.deepEqual(readdirSync(out).sort(), ["OpenClaw Shell", "OpenClaw Shell.zip"].sort());
  assert.deepEqual(readdirSync(path.join(out, "OpenClaw Shell")), [exe]);
  // A second run has nothing to remove and does not fail.
  assert.deepEqual(removeInstallerScripts(out), []);
  assert.deepEqual(removeInstallerScripts(path.join(root, "gone")), []);
});

test("a staging copy is reused for the install, not moved out of the build", (context) => {
  const { buildDir, installDir, backupDir } = fixture(context);
  installBuild({ buildDir, installDir, entries, backupDir });
  // The build folder stays a complete release to copy from again.
  assert.equal(readFileSync(path.join(buildDir, exe), "utf8"), "new exe");
  assert.equal(readFileSync(path.join(buildDir, "nsh", "app.json"), "utf8"), '{"new":true}');
});
