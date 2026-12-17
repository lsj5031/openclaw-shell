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

/** The old entry waits under this name, in the same folder, during the swap. */
const keptPrefix = ".openclaw-shell-replaced-";

export interface InstallOptions {
  /** The folder the packager produced, for example `.nsh/build/OpenClaw Shell`. */
  buildDir: string;
  /** The folder the app runs from, for example `.nsh/out/OpenClaw Shell`. */
  installDir: string;
  /** The entries the packager produced. Defaults to `<name>.exe` and `nsh`. */
  entries?: string[];
  /** Where the new build is staged before the swap. A temp folder by default. */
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

/** The install failed and an old entry could not be put back. */
export class RestoreError extends PackageError {
  /** One line per entry that is missing from the install folder now. */
  readonly missing: string[];
  readonly previous: Error;

  constructor(missing: string[], previous: Error) {
    super(
      `the install failed and these entries are missing from the install folder: ${missing.join("; ")}. ` +
        "Put them back by hand before you start the app. " +
        `The copy failed with: ${previous.message}`,
    );
    this.missing = missing;
    this.previous = previous;
  }
}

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
  const staged = path.join(work, "staged");
  fs.mkdirSync(staged, { recursive: true });

  try {
    // Stage first: a short read of the new build must not leave a half install.
    for (const entry of entries) fs.cpSync(path.join(buildDir, entry), path.join(staged, entry), { recursive: true });

    // Each old entry waits under a name in the same folder, so putting it back is
    // one rename on the same volume, never a copy that can stop halfway.
    const kept: { entry: string; aside: string | null }[] = [];
    try {
      for (const [index, entry] of entries.entries()) {
        const target = path.join(installDir, entry);
        let aside: string | null = null;
        if (fs.existsSync(target)) {
          aside = path.join(installDir, `${keptPrefix}${process.pid}-${index}-${entry}`);
          // A copy left by a run that was killed: it cannot be the current one.
          fs.rmSync(aside, { recursive: true, force: true });
          fs.renameSync(target, aside);
        }
        // Recorded before the copy, so a copy that fails still has an old copy to
        // put back.
        kept.push({ entry, aside });
        copyEntry(path.join(staged, entry), target);
      }
    } catch (error) {
      const missing: string[] = [];
      for (const { entry, aside } of kept.reverse()) {
        const target = path.join(installDir, entry);
        try {
          // Remove the half-written new copy first; the old one cannot land on it.
          fs.rmSync(target, { recursive: true, force: true });
          if (aside) fs.renameSync(aside, target);
        } catch (restoreError) {
          if (aside) {
            const detail = restoreError instanceof Error ? restoreError.message : String(restoreError);
            missing.push(`${entry} (old copy kept at ${aside}; ${detail})`);
          }
        }
      }
      if (missing.length > 0) {
        throw new RestoreError(missing, error instanceof Error ? error : new Error(String(error)));
      }
      throw error;
    }

    // The install is whole; the copies that were put aside can go.
    for (const { aside } of kept) {
      if (aside) fs.rmSync(aside, { recursive: true, force: true });
    }

    const exe = path.join(installDir, entries.find((entry) => entry.toLowerCase().endsWith(".exe")) ?? entries[0]);
    return { installed: entries, exe, bytes: fs.statSync(exe).size };
  } finally {
    // The staging copy would otherwise sit in %TEMP% after every install.
    if (owned) fs.rmSync(work, { recursive: true, force: true });
  }
}

/**
 * Removes the Inno Setup scripts the packager wrote into `dir`, and nothing else. A folder with no
 * script is fine: the packager only writes one when it builds for an installer. Returns the names
 * it removed.
 */
export function removeInstallerScripts(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const removed: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".iss")) continue;
    fs.rmSync(path.join(dir, entry.name), { force: true });
    removed.push(entry.name);
  }
  return removed;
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

  // The packager also writes an Inno Setup script: this app ships a portable zip only, no installer.
  removeInstallerScripts(buildRoot);

  // `nsh package` embeds one resample of the icon. Replace the exe's icon group with the
  // full size set, put the same multi-size .ico in nsh\, then rebuild the zip from the
  // patched folder so the portable archive carries the same icon as the installed app.
  const buildDir = path.join(buildRoot, name);
  const buildExe = path.join(buildDir, `${name}.exe`);
  const python = process.env.PYTHON ?? "python";
  for (const [script, args] of [
    ["embed-icon.py", [buildExe]],
    ["zip-dist.py", [buildDir, path.join(buildRoot, `${name}.zip`)]],
  ] as [string, string[]][]) {
    if (script === "zip-dist.py") {
      fs.copyFileSync(path.join(appRoot, "assets", "icon.ico"), path.join(buildDir, "nsh", "icon.ico"));
    }
    const step = spawnSync(python, [path.join(appRoot, "tools", script), ...args], { stdio: "inherit" });
    if (step.error) {
      console.error(`package: ${script} could not start: ${step.error.message}`);
      process.exit(2);
    }
    if (step.status !== 0) {
      console.error(`package: ${script} exited with code ${step.status}; nothing was installed`);
      process.exit(2);
    }
  }

  try {
    const result = installBuild({
      buildDir,
      installDir,
      entries: [`${name}.exe`, "nsh"],
    });
    console.log(`package: installed ${result.installed.join(", ")} in ${installDir}`);
    console.log(`package: ${result.exe} (${(result.bytes / 1024 / 1024).toFixed(1)} MB)`);
    console.log("package: state\\ was not read or changed");
  } catch (error) {
    console.error(`package: ${error instanceof Error ? error.message : String(error)}`);
    // A restore that failed already said the folder is not whole; do not
    // contradict it with the success line.
    if (!(error instanceof RestoreError)) {
      console.error("package: the install folder is back as it was");
    }
    process.exit(2);
  }
}
