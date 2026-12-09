// Packages the app without losing state\.
//
//   node tools/package.ts
//   node tools/package.ts --state <dir>   protect another app folder's state
//   node tools/package.ts --dry-run       report only, run nothing
//
// `nsh package --target windows` rebuilds .nsh/out/OpenClaw Shell, so the state
// folder beside the exe is lost. This wrapper copies state out first and checks
// every file by SHA-256. When the copy does not verify, it stops before the
// build and leaves the original alone. After the build it puts the same bytes
// back and checks them again. The zip never contains state.
//
// Type annotations only: Node 24 strips them.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** The upgrade cannot continue without removing data. Nothing was deleted. */
export class UpgradeRefused extends Error {}

const appRoot = path.resolve(import.meta.dirname, "..");
const outputDir = path.join(appRoot, ".nsh", "out", "OpenClaw Shell");

/** Relative path to SHA-256 for every file below `dir`. */
export function manifest(dir: string): Map<string, string> {
  const files = new Map<string, string>();
  const walk = (current: string, prefix: string): void => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full, relative);
      else if (entry.isFile()) {
        files.set(relative, createHash("sha256").update(fs.readFileSync(full)).digest("hex"));
      }
    }
  };
  walk(dir, "");
  return files;
}

/** Refuses when `dir` does not hold exactly the files in `expected`. */
export function verifyCopy(source: string, dir: string, expected: Map<string, string>): void {
  const actual = manifest(dir);
  const damaged = [...expected].filter(([name, hash]) => actual.get(name) !== hash).map(([name]) => name);
  const extra = [...actual.keys()].filter((name) => !expected.has(name));
  if (damaged.length || extra.length) {
    throw new UpgradeRefused(
      `the copy at ${dir} does not match ${source}` +
        (damaged.length ? `; missing or changed: ${damaged.join(", ")}` : "") +
        (extra.length ? `; unexpected: ${extra.join(", ")}` : ""),
    );
  }
}

/** Copies `from` to `to` and refuses when the result is not byte-identical. */
export function copyVerified(from: string, to: string): Map<string, string> {
  const expected = manifest(from);
  fs.rmSync(to, { recursive: true, force: true });
  fs.cpSync(from, to, { recursive: true });
  verifyCopy(from, to, expected);
  return expected;
}

export interface UpgradeOptions {
  /** The live state folder, for example `.nsh/out/OpenClaw Shell/state`. */
  stateDir: string;
  /** Where the copy is kept during the build. */
  backupDir: string;
  /** Runs the packaging command and returns its exit code. */
  runPackage: () => number;
  copy?: (from: string, to: string) => Map<string, string>;
  log?: (line: string) => void;
}

export interface UpgradeResult {
  /** `none` when there was no state to keep, `kept` after a verified restore. */
  status: "none" | "kept";
}

/** The files that must come back for the pairing to survive the build. */
const pairingFiles = ["identity.json", "gateway.json", "config.json"];

export function upgrade(options: UpgradeOptions): UpgradeResult {
  const { stateDir, backupDir, runPackage, copy = copyVerified, log = console.log } = options;
  fs.mkdirSync(path.dirname(backupDir), { recursive: true });

  if (!fs.existsSync(stateDir) || manifest(stateDir).size === 0) {
    log(`package: ${stateDir} has no state; nothing to keep`);
    const code = runPackage();
    if (code !== 0) throw new Error(`nsh package exited with code ${code}`);
    return { status: "none" };
  }

  log(`package: keeping ${stateDir}`);
  // Refusal happens here, before anything is built or deleted.
  const kept = copy(stateDir, backupDir);
  fs.writeFileSync(path.join(backupDir, "..", "openclaw-shell-state-manifest.txt"),
    [...kept].map(([name, hash]) => `${hash}  ${name}`).join("\n") + "\n");

  let code: number | null = null;
  let failure: unknown = null;
  try {
    code = runPackage();
  } catch (error) {
    failure = error;
  }

  // The restore runs even when the build failed: the folder must not stay empty.
  copy(backupDir, stateDir);
  const missing = pairingFiles.filter((name) => kept.has(name) && !fs.existsSync(path.join(stateDir, name)));
  if (missing.length) {
    throw new UpgradeRefused(
      `the upgrade did not restore ${missing.join(", ")} to ${stateDir}; the copy is at ${backupDir}`,
    );
  }
  if (failure) throw failure;
  if (code !== 0) throw new Error(`nsh package exited with code ${code}; state was restored`);
  log(`package: ${stateDir} restored (${kept.size} files)`);
  return { status: "kept" };
}

function argument(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const args = process.argv.slice(2);
  const stateDir = path.resolve(argument(args, "--state") ?? path.join(outputDir, "state"));
  const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), "openclaw-shell-state-"));
  if (args.includes("--dry-run")) {
    const files = fs.existsSync(stateDir) ? manifest(stateDir) : new Map<string, string>();
    console.log(`package: state ${stateDir}`);
    console.log(`package: ${files.size} files would be kept`);
    for (const name of files.keys()) console.log(`  ${name}`);
  } else {
    try {
      upgrade({
        stateDir,
        backupDir,
        runPackage: () => {
          const build = spawnSync("nsh", ["package", "--target", "windows"], { stdio: "inherit" });
          if (build.error) throw new Error(`nsh package could not start: ${build.error.message}`);
          return build.status ?? 1;
        },
      });
      fs.rmSync(backupDir, { recursive: true, force: true });
    } catch (error) {
      console.error(`package: ${error instanceof Error ? error.message : String(error)}`);
      console.error(`package: the state copy is kept at ${backupDir}`);
      process.exit(2);
    }
  }
}
