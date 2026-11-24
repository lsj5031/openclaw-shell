// Regenerates the build-time network grant in nsh.json from the active
// OpenClawTray profile. Run before `nsh build` / `nsh package`:
//
//   node tools/configure.ts
//
// The gateway host is a capability baked into the build, so changing gateways
// means re-running this. Type annotations only: Node 24 strips them.

import fs from "node:fs";
import path from "node:path";

interface GatewayEntry {
  id: string;
  url?: string;
  isLocal?: boolean;
  requiresV2Signature?: boolean;
}

interface GatewaysDoc {
  activeId: string;
  gateways: GatewayEntry[];
}

const appRoot = path.resolve(import.meta.dirname, "..");
const profileRoot = path.join(process.env.APPDATA ?? "", "OpenClawTray");
const configPath = path.join(appRoot, "nsh.json");

function fail(message: string): never {
  throw new Error(`configure: ${message}`);
}

if (!fs.existsSync(path.join(profileRoot, "gateways.json"))) {
  fail(`no profile at ${profileRoot}`);
}

const gateways = JSON.parse(
  fs.readFileSync(path.join(profileRoot, "gateways.json"), "utf8"),
) as GatewaysDoc;
const active = gateways.gateways.find((entry) => entry.id === gateways.activeId);
if (!active) fail(`active gateway ${gateways.activeId} is missing from gateways.json`);
if (!active.url) fail("the active gateway has no URL");

const parsed = new URL(active.url);
const host = parsed.hostname;
const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
config.capabilities ??= {};
config.capabilities.network ??= {};
const hosts: string[] = Array.isArray(config.capabilities.network.hosts)
  ? config.capabilities.network.hosts
  : [];
if (!hosts.includes(host)) hosts.push(host);
config.capabilities.network.hosts = hosts;
fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);

console.log(`configure: ${parsed.protocol}//${host} is granted in nsh.json`);
if (parsed.protocol === "ws:" && !["localhost", "127.0.0.1", "::1", "[::1]"].includes(host)) {
  console.log(
    "configure: plaintext LAN endpoint. The app asks once in the UI; consent is stored in state/config.json.",
  );
}
if (active.requiresV2Signature) {
  console.log("configure: this gateway is marked requiresV2Signature; the client respects it.");
}
