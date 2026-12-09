import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { disagreements, writeVersion } from "./version.ts";

const files = ["version.json", "nsh.json", "Cargo.toml", "package.json", "lib/gateway/protocol.ts"];

function fixture(context) {
  const root = mkdtempSync(path.join(tmpdir(), "openclaw-version-"));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  for (const name of files) {
    const target = path.join(root, name);
    mkdirSync(path.dirname(target), { recursive: true });
    copyFileSync(new URL(`../${name}`, import.meta.url), target);
  }
  return root;
}

test("the repository version files agree", () => {
  assert.deepEqual(disagreements(), []);
});

test("a hand-edited Cargo version is reported", (context) => {
  const root = fixture(context);
  const cargo = path.join(root, "Cargo.toml");
  writeFileSync(cargo, readFileSync(cargo, "utf8").replace(/^(version\s*=\s*)"[^"]*"/m, '$1"9.9.9"'));
  const found = disagreements(root);
  assert.equal(found.length, 1);
  assert.match(found[0], /Cargo\.toml version is 9\.9\.9/);
});

test("a stale nsh build number is reported", (context) => {
  const root = fixture(context);
  const file = path.join(root, "nsh.json");
  const nsh = JSON.parse(readFileSync(file, "utf8"));
  nsh.build = 7;
  writeFileSync(file, JSON.stringify(nsh, null, 2));
  assert.match(disagreements(root).join("\n"), /nsh\.json build is 7/);
});

test("a hand-edited APP_VERSION is reported", (context) => {
  const root = fixture(context);
  const file = path.join(root, "lib", "gateway", "protocol.ts");
  writeFileSync(file, readFileSync(file, "utf8")
    .replace(/^export const APP_VERSION = "[^"]*";$/m, 'export const APP_VERSION = "9.9.9";'));
  const found = disagreements(root);
  assert.equal(found.length, 1);
  assert.match(found[0], /lib\/gateway\/protocol\.ts APP_VERSION is 9\.9\.9/);
});

test("a missing package.json version is reported", (context) => {
  const root = fixture(context);
  const file = path.join(root, "package.json");
  const pkg = JSON.parse(readFileSync(file, "utf8"));
  delete pkg.version;
  writeFileSync(file, JSON.stringify(pkg, null, 2));
  assert.match(disagreements(root).join("\n"), /package\.json version is missing/);
});

test("write copies version.json into every file", (context) => {
  const root = fixture(context);
  writeFileSync(path.join(root, "version.json"), JSON.stringify({ version: "2.3.4", build: 9 }));
  writeVersion(root);
  assert.deepEqual(disagreements(root), []);
  const nsh = JSON.parse(readFileSync(path.join(root, "nsh.json"), "utf8"));
  assert.equal(nsh.version, "2.3.4");
  assert.equal(nsh.build, 9);
  const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  assert.equal(pkg.version, "2.3.4");
  assert.ok(readFileSync(path.join(root, "Cargo.toml"), "utf8").includes('version = "2.3.4"'));
  // Other fields are kept.
  assert.ok(readFileSync(path.join(root, "Cargo.toml"), "utf8").includes('edition = "2024"'));
  assert.equal(pkg.name, "openclaw-shell");
  const protocol = readFileSync(path.join(root, "lib", "gateway", "protocol.ts"), "utf8");
  assert.ok(protocol.includes('export const APP_VERSION = "2.3.4";'));
  // The rest of the contract is untouched.
  assert.ok(protocol.includes("export const PROTOCOL = 4;"));
});

test("the command exits 1 when the files disagree", (context) => {
  const root = fixture(context);
  // The tool reads version.json from the folder above its own tools/ folder.
  const tool = path.join(root, "tools", "version.ts");
  mkdirSync(path.join(root, "tools"));
  copyFileSync(new URL("./version.ts", import.meta.url), tool);
  const run = (args) => execFileSync(process.execPath, [tool, ...args], { cwd: root, stdio: "pipe" });
  assert.match(run([]).toString(), /in nsh\.json, Cargo\.toml, package\.json and lib\/gateway\/protocol\.ts/);
  writeFileSync(path.join(root, "version.json"), JSON.stringify({ version: "2.3.4", build: 1 }));
  assert.throws(() => run([]), (error) => error.status === 1 && /version:/.test(String(error.stderr)));
  run(["--write"]);
});
