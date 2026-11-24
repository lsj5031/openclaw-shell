# OpenClaw Shell

A portable Windows client for a remote OpenClaw gateway: a native chat window
(no WebView) plus a node connection, in one folder — no installer, no setup
wizard, no WebView2.

Read `DESIGN.md` for the architecture and `JOURNAL.md` for what was verified
against a live gateway, including the bugs found on the way.

## Run (development)

```sh
nsh update                 # 0.6.1 or newer
node tools/configure.ts    # grants the profile's gateway host in nsh.json
nsh run
```

State and logs live beside the development host:
`target/debug/state/config.json`, `target/debug/state/shell.log`.

## Package (portable)

```sh
node tools/configure.ts
nsh package --target windows
```

Ship the produced directory as a zip. `OpenClaw Shell.exe` sits beside `nsh\`,
`capabilities.json` and the app's resources. Unzip anywhere and run the exe;
`state\` is created next to it.

### First run

Windows Firewall asks once whether to let the exe through. **Allow it**, then
keep the folder path stable: the rule matches that path, so moving the
unzipped folder makes Windows ask again. The app only makes outbound
connections to the gateway.

Packaging rebuilds the output directory and removes `state\`; copy the folder
somewhere permanent before storing tokens or changing settings.

## Verify the window chrome

```sh
nsh package --target windows
cargo run --manifest-path tools/hwnd-check/Cargo.toml -- ".nsh/out/OpenClaw Shell"
```

The check starts a temporary copy of the packaged exe with an empty profile,
inspects the real HWND (client vs
non-client geometry, `WS_CAPTION`, hit tests), captures `hwnd.png`, and drives
maximize and close with window messages. It never moves the mouse. Add
`capture` as a second argument to screenshot a live gateway using the paired
profile and a temporary copy of the package settings. Both modes leave the
supplied package directory intact.

## What it does

- **Operator socket** — `gateway-client` / mode `ui`, scopes
  `operator.admin`, `operator.pairing`. Chat history, send, abort, sessions.
- **Node socket** — `node-host` / mode `node`, scopes `[]`. Advertises
  `device.info`, `device.status`, `system.notify` (tier A); optionally
  `system.which`, `system.run.prepare`, `system.run` (tier B, off by default,
  unsandboxed).
- **Tray** — connection state in the tooltip, a popover, retry/turn-off, quit.
- **Window chrome** — one integrated header with branding and native
  minimize/maximize/close; no system caption (`titleBar: { style: "hidden" }`).
  The empty header is a native caption (drag, double-click maximize, snap);
  close hides the window into the tray, and Quit is in the tray menu.

## Profile compatibility

The shell **reads** `%APPDATA%\OpenClawTray` in place and **only writes** its own
`state\config.json`:

- `settings.json` — gateway URL, node flags, theme/show preferences.
- `gateways.json` — active id, URL, shared gateway token, v2 hint, identity dir.
- `gateways\<id>\device-key-ed25519.json` — the Ed25519 seed and both device
  tokens. The seed never leaves the Rust module; TSX only receives signatures.

`settings.json` is never rewritten. Tokens issued by `hello-ok.auth.deviceToken`
are stored in `state\config.json` (per gateway and role), so a rotation does not
force a re-pair and does not touch the old app's files.

If the installed tray app is running — `OpenClaw.Tray.WinUI.exe` (or an older
`OpenClawTray.exe`) — the node socket yields to it (a named mutex keyed by
gateway and device id keeps one owner) while chat stays connected. The header
shows `node idle` and the tray panel says why.

## Security

- `wss://` is accepted; `ws://` only for loopback or after an explicit,
  per-host consent stored in `state\config.json`. A TLS failure stops the
  connection rather than falling back.
- The device signature is `Ed25519(v3|device|client|mode|role|scopes|signedAt|token|nonce|platform|family)`,
  base64url, signed in Rust.
- Tier B is off by default. Each local approval identifies a Windows `.exe`
  and its complete argument list. An empty list authorizes zero executions.
  Existing executable-name-only approvals must be entered again in Settings.
  Approved programs run with the desktop user's permissions.
  Use `system.run` with a direct executable and argument array. OpenClaw
  `v2026.11.8` wraps its stock Windows agent `exec` requests in a shell, so
  those requests fall outside a direct executable approval.

## Known limits

- No camera, screen, canvas, STT/TTS, location, browser proxy, Ollama, MCP or
  file worker; those are not advertised.
- `device.status` reports OS, CPU, memory, uptime and a nominal thermal state;
  disk is reported as not collected.
- Dev builds put state under `target/debug/state`; packaged builds put it next
  to the exe.
