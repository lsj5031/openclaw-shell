// Packages a release and installs it without touching state\.
//
//   node tools/package.ts
//   node tools/package.ts --install <dir> --build <dir> --name "<app name>"
//
// `nsh package` wipes the folder it writes into, so this tool never packages
// into the folder the app runs from. It packages into .nsh/build, then copies
// only the files the packager produced (<name>.exe and nsh\) over the install
// folder. state\ is never written, moved or deleted, and a file the packager
// did not produce is left alone. A copy that fails halfway puts back what it
// replaced, and the staging folder is removed on success and on failure.
//
// Type annotations only: Node 24 strips them.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const appRoot = path.resolve(import.meta.dirname, "..");

/** The packager would delete these from the install folder; refuse them. */
const protectedNames = new Set(["state", "identity.json", "gateway.json", "config.json"]);

export interface InstallOptions {
  /** The folder the packager produced, for example `.nsh/build/OpenClaw Shell`. */
  buildDir: string;
  /** The folder the app runs from, for example `.nsh/out/OpenClaw Shell`. */
  installDir: string;
  /** The entries the packager produced. Defaults to `<name>.exe` and `nsh`. */
  entries?: string[];
  /** Where replaced files wait during the swap. A temp folder by default. */
  backupDir?: string;
  /** Where the staging folder is made when `backupDir` is not given. `os.tmpdir()`. */
  workRoot?: string;
  /** One file or folder moved into place; a seam for the failure test. */
  copyEntry?: (from: string, to: string) => void;
}

export interface InstallResult {
  installed: string[];
  exe: string;
  bytes: number;
}

export class PackageError extends Error {}

/** Rename when the volumes match, copy and delete when they do not. */
export function move(from: string, to: string): void {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try {
    fs.renameSync(from, to);
  } catch (error) {
    if ((error as { code?: string }).code !== "EXDEV") throw error;
    fs.cpSync(from, to, { recursive: true });
    fs.rmSync(from, { recursive: true, force: true });
  }
}

function checkEntries(entries: string[], buildDir: string): void {
  if (entries.length === 0) throw new PackageError("the packager produced nothing to install");
  for (const entry of entries) {
    if (entry !== path.basename(entry) || entry === "." || entry === "..") {
      throw new PackageError(`refusing the entry ${entry}: only plain names in the install folder`);
    }
    if (protectedNames.has(entry.toLowerCase())) {
      throw new PackageError(`refusing the entry ${entry}: state\ and its files are never replaced`);
    }
    if (!fs.existsSync(path.join(buildDir, entry))) {
      throw new PackageError(`the packager did not produce ${entry} in ${buildDir}`);
    }
  }
}

/** Copies the produced entries over the install folder, and nothing else. */
export function installBuild(options: InstallOptions): InstallResult {
  const { buildDir, installDir, backupDir, copyEntry = move } = options;
  const entries = options.entries ?? [];
  checkEntries(entries, buildDir);
  // A first release has no app folder yet; there is nothing there to protect.
  fs.mkdirSync(installDir, { recursive: true });

  // A folder this call made is this call's to remove; a caller's backup folder is not.
  const owned = backupDir === undefined;
  const work = backupDir ?? fs.mkdtempSync(path.join(options.workRoot ?? os.tmpdir(), "openclaw-shell-install-"));
  try {
    const staged = path.join(work, "staged");
    const replaced = path.join(work, "replaced");
    fs.mkdirSync(staged, { recursive: true });
    fs.mkdirSync(replaced, { recursive: true });

    // Stage first: a short read of the new build must not leave a half install.
    for (const entry of entries) fs.cpSync(path.join(buildDir, entry), path.join(staged, entry), { recursive: true });

    const done: string[] = [];
    try {
      for (const entry of entries) {
        const target = path.join(installDir, entry);
        if (fs.existsSync(target)) copyEntry(target, path.join(replaced, entry));
        copyEntry(path.join(staged, entry), target);
        done.push(entry);
      }
    } catch (error) {
      for (const entry of done.reverse()) {
        fs.rmSync(path.join(installDir, entry), { recursive: true, force: true });
        const previous = path.join(replaced, entry);
        if (fs.existsSync(previous)) move(previous, path.join(installDir, entry));
      }
      throw error;
    }

    const exe = path.join(installDir, entries.find((entry) => entry.toLowerCase().endsWith(".exe")) ?? entries[0]);
    return { installed: entries, exe, bytes: fs.statSync(exe).size };
  } finally {
    // The staging copy would otherwise sit in %TEMP% after every install.
    if (owned) fs.rmSync(work, { recursive: true, force: true });
  }
}

/** The app name the packager uses for its folder and exe. */
export function appName(root = appRoot): string {
  const config = JSON.parse(fs.readFileSync(path.join(root, "nsh.json"), "utf8")) as { name?: string };
  if (!config.name) throw new PackageError("nsh.json has no name");
  return config.name;
}

function argument(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const args = process.argv.slice(2);
  const name = argument(args, "--name") ?? appName();
  const buildRoot = path.resolve(argument(args, "--build") ?? path.join(appRoot, ".nsh", "build"));
  const installDir = path.resolve(argument(args, "--install") ?? path.join(appRoot, ".nsh", "out", name));

  // The build folder is never the install folder: the packager wipes its output.
  if (path.resolve(buildRoot, name) === installDir) {
    console.error("package: the install folder must not be the packager's output folder, it gets wiped");
    process.exit(2);
  }

  const build = spawnSync("nsh", ["package", "--target", "windows", "-o", buildRoot], { stdio: "inherit" });
  if (build.error) {
    console.error(`package: nsh package could not start: ${build.error.message}`);
    process.exit(2);
  }
  if (build.status !== 0) {
    console.error(`package: nsh package exited with code ${build.status}; nothing was installed`);
    process.exit(2);
  }

  try {
    const result = installBuild({
      buildDir: path.join(buildRoot, name),
      installDir,
      entries: [`${name}.exe`, "nsh"],
    });
    console.log(`package: installed ${result.installed.join(", ")} in ${installDir}`);
    console.log(`package: ${result.exe} (${(result.bytes / 1024 / 1024).toFixed(1)} MB)`);
    console.log("package: state\\ was not read or changed");
  } catch (error) {
    console.error(`package: ${error instanceof Error ? error.message : String(error)}`);
    console.error("package: the install folder is back as it was");
    process.exit(2);
  }
}
