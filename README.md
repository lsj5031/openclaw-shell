# OpenClaw Shell

<img src="assets/icon.png" alt="The OpenClaw claw on Space Dark" width="72" align="right">

A portable Windows client for a remote [OpenClaw](https://github.com/openclaw/openclaw)
gateway. One window, one tray icon, one folder: native chat UI, no WebView2, no
installer, no setup wizard, no gateway install.

**Build it:** `nsh upgrade && nsh run` for a development build, or `node tools/package.ts` for a portable Windows build in `.nsh\build\OpenClaw Shell.zip` (see [Package](#package)). It runs on Windows 10 and 11, x64 only.

OpenClaw Shell is only the desktop client. The OpenClaw gateway is a separate product that you install and run yourself.

The UI is TSX rendered by NSH (Direct2D/DirectWrite on Windows). A Rust module
beside it handles the device identity, Ed25519 signing, portable state, and
optional remote command execution for the gateway. On first run it connects to
the gateway you enter and creates this shell's own device key; an existing
OpenClaw desktop profile is still read in place when present. It joins the
gateway as both an operator (chat) and a node.

The mark is the bounded real oval of the elliptic curve `y² = x(x−1)(x−2)`,
rebuilt from a 21-term Fourier series and cut into a lobster claw. Claw Red on
Space Dark is OpenClaw's identity; the same geometry is the header and tray
panel mark, the notification-area icon (`assets/claw.svg`), and the app icon
(`assets/icon.png`).

Replies are rendered by NSH's native `TextView`: headings, emphasis, lists,
tables, links, and fenced code all arrive as real text. PNG and JPEG previews
appear inline when available. Select an image to enlarge it, and press Escape
to return to the preview. Other attachments, `MEDIA:` lines, and file paths
reported by tools appear as file cards. Opening
a gateway-hosted PDF downloads it to `state/artifacts/` and opens it in your
Windows PDF reader. Inline PDFs use the same reader. The card shows the saved
path if Windows cannot open it.
Tool-only turns stay out of the transcript. Session rows come from the gateway's official
`sessions.list` shape (pinned, unread, active run, archived); previews for the
visible attention/recent rows come from one bounded `sessions.preview` batch,
while a Recent row's first message is read from the transcript head with `chat.history`,
and opening a session acknowledges its read state with `sessions.patch`.

## Screenshots

![The console: sessions on the left, the chat pane at rest](docs/screenshots/01-console.png)

The console. Sessions sit on the left, and the pane waits for a chat.

![A run in progress: the reply streams in, with Stop beside the composer](docs/screenshots/02-running-session.png)

A run in progress. The reply arrives as native text, and **Stop** sits beside the composer.

![Settings: the gateway connection, remote commands, and the shell-access switch](docs/screenshots/03-settings.png)

Settings. The gateway connection, remote commands, and the switch that lets the gateway run shell commands on this PC.

![First run: connect to your gateway](docs/screenshots/04-first-run.png)

First run. Enter the gateway address and token once; this PC keeps its own device key.

![The console in the light appearance: the same window, light](docs/screenshots/05-console-light.png)

The console in light. The same window and the same place, in the app's light appearance.

These pictures come from the app itself, on fixed demo data. `scripts/visual.sh`
takes the whole set in a window; see `docs/screenshots/README.md`.

## Requirements

- Windows 10/11
- NSH **0.9.0+** (`nsh upgrade`)
- Node 24 (for `tools/configure.ts` and the tests)
- Rust stable with edition 2024 support (Cargo builds the native module)
- A remote OpenClaw gateway URL and its token. Setup creates this shell's own
  Ed25519 device key in `state\identity.json`. If `%APPDATA%\OpenClawTray`
  exists, the shell reuses that profile instead and never rewrites it

## Run from source

```sh
nsh upgrade                # once
nsh run
```

When no OpenClaw profile exists, first launch opens **Connect to your gateway**:
enter the gateway address (`wss://…`, or `ws://…` on a trusted LAN) and its token. `nsh.json` grants any
host, so a packaged build can reach the gateway you choose at runtime; `ws://`
off loopback still asks for explicit consent.

To restrict a build to the active companion gateway, run `node tools/configure.ts`
before building. It replaces the entire host list in `nsh.json` with that hostname.

Development state and logs:

```text
target/debug/state/config.json   UI preferences, saved tokens, allowlist
target/debug/state/shell.log     rotating connection log, written as given
```

## Package

```sh
node tools/package.ts

# Do not run this for a release: it wipes its output folder, state\ included.
nsh package --target windows
```

`node tools/package.ts` packages into `.nsh\build\OpenClaw Shell\` and copies
only the files the packager produces — `OpenClaw Shell.exe` and `nsh\` — over
the app folder `.nsh\out\OpenClaw Shell\`:

1. It never writes, moves or deletes `state\`.
2. It leaves every other file in the folder alone.
3. If the copy fails halfway, it puts back the files it replaced.

`--install <folder>` and `--build <folder>` choose other folders.

Output:

```text
.nsh\build\OpenClaw Shell\        the new package: exe and nsh\
.nsh\build\OpenClaw Shell.zip     the same folder, zipped, for other PCs
.nsh\out\OpenClaw Shell\          the app folder you run
```

`OpenClaw Shell.exe` sits beside `nsh\`, `capabilities.json`, and resources.
Unzip anywhere and run the exe; `state\` is created next to it.

Notes:

- Windows Firewall asks once. **Allow it**, and keep the folder path stable —
  the rule matches that path, so moving the folder prompts again. The app only
  makes outbound connections to the gateway.
- `node tools/package.ts` keeps `state\`. A bare `nsh package` wipes its output
  folder, so packaging into the folder you run has no device key afterwards and
  asks for a gateway token again. The zip never contains `state\`.
- `nsh` also writes `OpenClaw Shell.iss`; the installer target needs Inno Setup
  6 separately. The portable folder and zip are complete without it.

## Upgrade

1. Quit OpenClaw Shell.
2. `node tools/package.ts` — it builds in `.nsh\build\` and copies the new exe
   and `nsh\` over the app folder. `state\` is not touched.
3. Start the exe.

The zip has no `state\` folder, so unzipping a release over an existing folder
keeps the device key and the saved tokens. Delete the whole folder and the
identity is gone; the next launch makes a new device key and the gateway must
approve it again.

## Component library

`components/ui/` holds the shadcn-nsh registry components this app installs on
demand: `nsh-ui.json` names the registry and its aliases, and `shadcn-nsh add
<name>` installs or refreshes a component (`shadcn-nsh add theme-*` a theme —
`themes/winui/` is the WinUI 3 one). Part of them is not wired into `App.tsx`
yet. That is a design-system choice, not dead code: nothing imports them, so a
build tree-shakes them out and they cost nothing at runtime, and deleting one
only means installing it again before it can be used. Keep them, and keep
`themes/winui/`, which is the theme the app can switch to while it runs, when
looking for code to remove.

## Tests

```sh
npm test                        # Node: protocol, state, and logo geometry
cargo test                      # native action and profile tests
nsh test sidebar-ui.test.tsx    # headless window: grouped sessions and search
nsh test daily-console-ui.test.tsx # connection, attention, recent, Copy and Attach
nsh test timeline-ui.test.tsx   # headless window: Markdown and artifacts
nsh test attachment-viewer-ui.test.tsx --target windows
node tools/tier-b-check.mjs     # live Tier B round-trip (approved exe, shell running)
node tools/tier-b-check.mjs --hostname  # prepare and run hostname with unrestricted access enabled
```

The Node tests cover the handshake and reconnect state machine, token rotation,
timeline reduction, Tier B policy, session orchestration and guarded read
acknowledgements, and the Fourier mark.
`cargo test` exercises the native action and profile code.
The window tests open `tests/SidebarFixture.tsx` and `tests/TimelineFixture.tsx`
with the native module attached.

`nsh test chat-recovery-ui.test.tsx` opens the native composer with an in-memory
scripted operator Gateway. It checks a PNG send interrupted before the ACK,
recovery of one user turn, Stop before the first token, and a follow-up with a
fresh key. It also checks an indistinguishable drop with no admission. Neither
case automatically resends. The fixture uses disposable storage and a simulated
socket, with no Gateway installation required.
The Windows attachment test uses the same synthetic histories and writes the
inline and enlarged JPEG screenshots in order to `target/`.

The composer keeps text and completed PNG chips in memory for each chat.
Switching chats or reopening the window restores that draft. Entering Setup
discards unsubmitted images, and returning to the same gateway restores draft
text. Picker and paste share PNG validation and keep valid files from mixed
batches. Enter sends and Shift+Enter inserts a newline. A local submission
clears the captured draft, so a delayed acknowledgment cannot clear later edits.

For the two pinned Gateway releases, Shell enables text and PNG submission
when the authenticated operator advertises `chat.send` with write authorization.
The Gateway still enforces upload and session policy. Cross-connection receipt
adoption and targeted Stop remain fixture-only pending live qualification.
The composer keeps unsupported images editable. **Delivery unconfirmed** offers review while the original
input is retained in memory. A replacement is a separate send and can duplicate
a turn that the Gateway already accepted. See the chat compatibility record in
`DESIGN.md` for the pinned source evidence.

## Verify the window chrome

Content screenshots do not prove the system caption is gone, so the repository
ships a hidden-HWND check:

```sh
nsh package --target windows
cargo run --manifest-path tools/hwnd-check/Cargo.toml -- ".nsh/out/OpenClaw Shell"
```

The check starts an isolated copy of the packaged exe with an empty profile and
inspects the real window without moving the pointer:

- `WS_CAPTION` is clear and non-client height is borders only
- corners hit-test as resize edges; the header is `HTCAPTION`
- the trailing cells are the OS's own min/max/close buttons
- Settings still hit-tests as client area
- caption double-click maximizes; `WM_CLOSE` hides to the tray

It captures `hwnd.png` in the current directory and leaves the supplied package
untouched. Add `capture` as a second argument to screenshot a live gateway with
the paired profile instead of an empty one.

Latest run against the packaged build (2026-11-25, 200% DPI): **PASS** —
`WS_CAPTION false`, frame height 0, `HTTOPLEFT` corner, `HTMINBUTTON` /
`HTMAXBUTTON` / `HTCLOSE` cells, maximize toggled, close hid the window.

## How it works

- **Operator socket** — `gateway-client` / mode `ui`, scopes
  `operator.admin`, `operator.pairing`. Chat history, send, abort, sessions,
  read acknowledgements (`sessions.patch`), and execution approvals. Session
  state follows the gateway's `sessions.changed`, `session.message`, and `chat`
  events rather than a private model.
- **Node socket** — `node-host` / mode `node`, scopes `[]`. Advertises six
  commands: `device.info`, `device.status`, `system.notify`, plus
  `system.which`, `system.run.prepare`, `system.run`. Remote commands are on by
  default and can be switched off in Settings, which drops the last three.
- **Tray** — connection state in the tooltip, a popover, retry / turn node off,
  open chat, quit. Closing the window hides it to the tray; Quit is in the tray
  menu.
- **Window chrome** — an integrated header with branding, status, Settings, and
  native minimize/maximize/close; no system caption
  (`window.titleBar.style: "hidden"`). The header stays a real Win32 caption for
  drag, double-click maximize, and snap layouts.

```
App.tsx                     tray + window routing
windows/                    ChatWindow, Setup, NodeSettings, TrayPanel
lib/state.ts                signals, sockets, sessions, config
lib/gateway/setup.ts        gateway URL rules for first-run setup
lib/gateway/                transport, handshake, operator/node dispatch
lib/model/                  timeline reducer
lib/ui/, components/ui/     theme, motion, vendored shadcn-nsh components
src/                        Rust profile, signing, state, Tier B actions
tools/                      configure, probe, node check, hwnd-check
tests/                      reducer and state tests
```

## Profile compatibility

The shell stores the gateway you enter in `state\gateway.json` and its own
Ed25519 key in `state\identity.json`; both stay beside the executable. The
private seed never leaves the Rust module; TSX only receives signatures. Tokens
issued by `hello-ok.auth.deviceToken` are saved in `state\config.json` per
gateway and role, so a rotation does not force a re-pair.

When `%APPDATA%\OpenClawTray` exists, the shell **reads** it in place and
**never writes** it:

- `settings.json` — gateway URL, node flags, theme/show preferences
- `gateways.json` — active id, URL, shared gateway token, v2 hint, identity dir
- `gateways\<id>\device-key-ed25519.json` — Ed25519 seed and both device tokens

A saved `state\gateway.json` takes precedence, so **Change gateway** in Settings
can move this shell to another gateway without touching the companion profile.
Setup waits for the new gateway to authenticate before replacing the saved
connection. During pairing, **Cancel and retry existing profile** returns to the saved
connection.
**Forget gateway** removes that saved file and returns to setup; the device key
and any companion profile stay on disk. `settings.json` and the companion's
identity are never rewritten.

If the installed tray app is running (`OpenClaw.Tray.WinUI.exe` or an older
`OpenClawTray.exe`), the node socket yields to it via a named mutex keyed by
gateway and device id, while chat stays connected. The header shows `node idle`
and the tray panel says why. The companion is not required: once it is removed,
this shell keeps the node.

## Remote commands

Enable **Remote commands** in Settings to let the gateway run a program on
this PC as the signed-in Windows user. The choice persists across launches.
Older installations keep their existing executable allowlist when unrestricted
commands are off. Fresh installations advertise device info, status, and notifications.

`state\config.json` records the choice as `allowAllCommands`. A command arrives
as a program plus an argument array; a bare program name is resolved on `PATH`.
Execution is unsandboxed, runs with the desktop user's permissions, and is capped
at 30 seconds and 256 KB of output. Keep it on only for a gateway you trust.

All-commands mode refuses a raw shell: `cmd`, `powershell`, `pwsh`, `wsl`, `sh`
and `bash` are denied. **Run shell commands** in Settings turns that on. It is
off by default and writes the same `allowShellInterpreters` key.

On 2026-11-25 the node registered six commands with gateway `2026.10.8`.
The live `--hostname` check prepared the command, ran the returned plan, and
received the Windows hostname with exit code 0.

## Security

- `wss://` is accepted; `ws://` only for loopback or after explicit, per-host
  consent stored in `state\config.json`. A TLS failure stops the connection
  rather than falling back.
- The gateway token is stored in `state\gateway.json`; the Ed25519 seed in
  `state\identity.json`. Keep `state\` with the app when moving the folder.
- `state\` and `state\shell.log` get a DACL of the current user, SYSTEM and
  Administrators, with inheritance off. Another Windows account cannot read the
  seed or the tokens. The tokens stay plaintext, as in the companion tray.
- Device signature:
  `Ed25519(v3|device|client|mode|role|scopes|signedAt|token|nonce|platform|family)`,
  base64url, signed in Rust.
- With **Remote commands** enabled, a gateway paired with this device can
  execute a program on this PC as the signed-in Windows user.
- `system.run` takes a program and an argument array. Execution is unsandboxed
  and capped at 30 seconds and 256 KB of output. The native module also enforces
  the exact executable and argument list in allowlist mode.

## Known limits

- No camera, screen, canvas, STT/TTS, location, browser proxy, Ollama, MCP, or
  file worker; those are not advertised.
- `device.status` reports OS, CPU, memory, uptime, battery level and state,
  fixed-disk volumes with total and free bytes, network interface kinds, and a
  nominal thermal state. `collectedAt` is an ISO 8601 timestamp.
- `nsh.json` grants all hosts so setup can connect to any gateway. Pin a host
  with `tools/configure.ts` if you prefer a narrower build.

`DESIGN.md` has the protocol and architecture rationale; `JOURNAL.md` records
what was verified against a live gateway, including the bugs found on the way.
