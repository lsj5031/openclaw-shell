// One place for the version. `version.json` feeds nsh.json, Cargo.toml and
// package.json.
//
//   node tools/version.ts           check them; exit 1 when they disagree
//   node tools/version.ts --write   copy version.json into all three
//
// Type annotations only: Node 24 strips them.

import fs from "node:fs";
import path from "node:path";

const appRoot = path.resolve(import.meta.dirname, "..");

export interface VersionFile {
  version: string;
  build: number;
}

export function readVersion(root = appRoot): VersionFile {
  const parsed = JSON.parse(fs.readFileSync(path.join(root, "version.json"), "utf8")) as Partial<VersionFile>;
  if (typeof parsed.version !== "string" || !/^\d+\.\d+\.\d+$/.test(parsed.version)) {
    throw new Error("version.json needs a version like 1.2.3");
  }
  if (!Number.isSafeInteger(parsed.build) || (parsed.build ?? 0) < 1) {
    throw new Error("version.json needs a build number of 1 or more");
  }
  return { version: parsed.version, build: parsed.build as number };
}

function cargoPackageVersion(root: string): string | null {
  const text = fs.readFileSync(path.join(root, "Cargo.toml"), "utf8");
  let section = "";
  for (const line of text.split(/\r?\n/)) {
    const header = line.match(/^\s*\[([^\]]+)\]/);
    if (header) {
      section = header[1].trim();
      continue;
    }
    if (section !== "package") continue;
    const value = line.match(/^\s*version\s*=\s*"([^"]*)"/);
    if (value) return value[1];
  }
  return null;
}

function setCargoPackageVersion(root: string, version: string): void {
  const file = path.join(root, "Cargo.toml");
  let section = "";
  const text = fs.readFileSync(file, "utf8");
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const next = lines.map((line) => {
    const header = line.match(/^\s*\[([^\]]+)\]/);
    if (header) {
      section = header[1].trim();
      return line;
    }
    if (section !== "package") return line;
    return line.replace(/^(\s*version\s*=\s*")([^"]*)(")/, `$1${version}$3`);
  });
  fs.writeFileSync(file, next.join(eol));
}

/** Reads the three files the version is written into. */
export function readTargets(root: string): {
  nsh: { version?: string; build?: number };
  cargo: string | null;
  pkg: { version?: string };
} {
  return {
    nsh: JSON.parse(fs.readFileSync(path.join(root, "nsh.json"), "utf8")),
    cargo: cargoPackageVersion(root),
    pkg: JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")),
  };
}

/** Every file that disagrees with version.json, as human-readable lines. */
export function disagreements(root = appRoot): string[] {
  const wanted = readVersion(root);
  const { nsh, cargo, pkg } = readTargets(root);
  const found: string[] = [];
  if (nsh.version !== wanted.version) found.push(`nsh.json version is ${nsh.version ?? "missing"}, version.json says ${wanted.version}`);
  if (nsh.build !== wanted.build) found.push(`nsh.json build is ${nsh.build ?? "missing"}, version.json says ${wanted.build}`);
  if (cargo !== wanted.version) found.push(`Cargo.toml version is ${cargo ?? "missing"}, version.json says ${wanted.version}`);
  if (pkg.version !== wanted.version) found.push(`package.json version is ${pkg.version ?? "missing"}, version.json says ${wanted.version}`);
  return found;
}

export function writeVersion(root = appRoot): void {
  const { version, build } = readVersion(root);

  const nshPath = path.join(root, "nsh.json");
  const nsh = JSON.parse(fs.readFileSync(nshPath, "utf8"));
  nsh.version = version;
  nsh.build = build;
  fs.writeFileSync(nshPath, `${JSON.stringify(nsh, null, 2)}\n`);

  setCargoPackageVersion(root, version);

  const pkgPath = path.join(root, "package.json");
  const { name, version: _previous, ...rest } = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  fs.writeFileSync(pkgPath, `${JSON.stringify({ name, version, ...rest }, null, 2)}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  if (process.argv.includes("--write")) {
    writeVersion();
    console.log("version: copied from version.json into nsh.json, Cargo.toml and package.json");
  } else {
    const found = disagreements();
    if (found.length) {
      for (const line of found) console.error(`version: ${line}`);
      process.exit(1);
    }
    const { version, build } = readVersion();
    console.log(`version: ${version} (build ${build}) in nsh.json, Cargo.toml and package.json`);
  }
}
