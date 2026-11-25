# OpenClaw Shell — Design Spec

A portable Windows companion for a **remote** OpenClaw gateway: a tray-resident
app that joins as a **node** and provides a **native chat UI** (no WebView), in a
single folder with no installer, no setup wizard, and no service.

Status: design. Not yet implemented.

Protocol target (checked 2026-11-25): OpenClaw `v2026.11.8`, published
2026-11-24, is the GitHub stable release and npm `latest`. It uses protocol 4.
The measurements in §1 describe the installed `2026.10.8` gateway. Run the
Phase 0 contract checks against a `v2026.11.8` gateway with its own paired test
profile, then repeat them against the installed gateway with its existing profile.

Upstream references at the target tag: [release](https://github.com/openclaw/openclaw/releases/tag/v2026.11.8),
[handshake](https://github.com/openclaw/openclaw/blob/v2026.11.8/docs/gateway/protocol/handshake.md),
[device authentication](https://github.com/openclaw/openclaw/blob/v2026.11.8/docs/gateway/protocol/auth.md),
and [node schemas](https://github.com/openclaw/openclaw/blob/v2026.11.8/packages/gateway-protocol/src/schema/nodes.ts).

---

## 1. Why

The current `openclaw-windows-node` app is a full product surface — WinUI 3,
~305k lines of C# (plus ~363k of tests), 70 XAML files, 519 MB installed in
1,227 files, 397 DLLs at the install root — and still routes chat through
WebView2 in places. This spec keeps the parts that matter (the gateway protocol,
the on-disk identity/profile) and replaces everything between them with a small
NSH app.

### Measured on this machine (2026-11-25)

| Fact | Value |
| --- | --- |
| Install footprint | 519 MB, 1,227 files, 397 root DLLs |
| Source | 304,496 lines C# in `src/`, 363,445 in `tests/` |
| Runtime stack | WinUI 3, Windows App SDK 2.6.5, .NET 10, self-contained, unpackaged |
| Shipped-but-optional | `DirectML.dll` 17.8 MB, `onnxruntime.dll` 16.5 MB, Whisper runtimes ×6 platforms, Kokoro/Piper assets |
| Timers | 32 timer instances; tray flyout uses two 150 ms `DispatcherTimer`s |
| Gateway | `ws://192.168.1.164:18789`, protocol 4, gateway `2026.10.8`, `authMode: token` |
| Handshake | reachable; server sends `connect.challenge` as the first frame |
| Identity | 32-byte Ed25519 seed, `deviceId = sha256(publicKey)`, operator token scopes `operator.admin`, `operator.pairing` |
| Toolchain | `nsh 0.6.0`; TSX app builds + headless-tests in 1.4 s; Node 24 present |

Not measured: live working set and cold-start time of the installed app (the
process was not running during the audit). Phase 0 captures a baseline.

## 2. Goals

1. **Chat that doesn't lag** — native views, no WebView2, no per-message
   re-layout of a browser engine.
2. **Join the remote gateway as a node** — the same device identity the existing
   app already paired; no re-pairing, no re-approval.
3. **Portable** — unzip a folder, run the exe. No installer, no MSIX, no WSL, no
   gateway install, no first-run wizard.
4. **Same profile on disk** — read `%APPDATA%\OpenClawTray` in place and reuse
   `device-key-ed25519.json`. Never rotate the identity.
5. Cold start to tray under ~150 ms; tray popover opens under ~50 ms.

## 3. Non-goals (explicitly out)

Setup/onboarding, gateway installation (native or WSL), MXC sandbox, local AI
(llama-server, model management), Whisper/Kokoro, Canvas/A2UI, dashboards,
WebView2 fallbacks, MCP server, file worker, config-schema editor, screen/camera
capture, speech, location, browser proxy, Ollama sharing, auto-update UI.

Consequence: this app is **not** a drop-in replacement for every capability of
the existing node. It is a chat + basic-node client. Keep the old app installed
if you need camera/screen/STT/TTS.

## 4. Architecture

NSH `mixed` template: one TSX app with one Rust crate beside it, one process, no
IPC. Service endpoints are `nsh`'s (native views, Direct2D/DirectWrite on
Windows); UI is TSX; everything cryptographic or OS-native is Rust.

```
openclaw-shell/
  App.tsx                      root; tray + window routing
  nsh.json                     capabilities, window, singleInstance
  Cargo.toml
  src/lib.rs                   #[native_module("openclaw-shell/native")]
                                 - read profile (settings/gateways/identity)
                                 - Ed25519 sign (ed25519-dalek); key never enters JS
                                 - portable config + state beside the exe
                                 - command execution for system.run (tier B)
                                 - detect a running OpenClawTray.exe
  lib/gateway/
    client.ts                  WS transport: request/response, reconnect, backoff
    connect.ts                 envelope builder + challenge handling (both roles)
    operator.ts                chat/sessions/approvals calls + event reduction
    node.ts                    registration + node.invoke dispatch
  lib/model/
    timeline.ts                message/tool/status reducer (pure, testable)
    sessions.ts
  components/ui/…              shadcn-nsh copies (see §7)
  windows/                     TrayPopover, Main, Approvals, Logs
  tools/configure.ts           reads the profile, writes network grants into nsh.json
  DESIGN.md
```

### Two connections, one identity

The gateway distinguishes roles at `connect`. A node connection has empty scopes
and cannot call `chat.*`; chat requires an operator connection. Both use the
same device key from the existing profile, and the profile already stores both
tokens.

| | Operator socket | Node socket |
| --- | --- | --- |
| `client.id` | `gateway-client` | `node-host` |
| `client.mode` | `ui` | `node` |
| `role` | `operator` | `node` |
| `scopes` | `["operator.admin","operator.pairing"]` | `[]` |
| `caps` | `["exec-approvals","model-selection-policy","chat-only-assistant-text"]` | capability list, tier-dependent |
| `commands` | `[]` | `["device.info","device.status","system.notify", …]` |
| `permissions` | `{}` | advertised switches |
| token | `DeviceToken` | `NodeDeviceToken` |
| used for | chat, sessions, approvals, presence | `node.invoke` |

`chat-only-assistant-text` matters: without it the gateway streams live
assistant text on both the agent and chat channels and the UI renders every
token twice.

Both sockets share reconnect policy and the same health state; either failing is
surfaced separately in the tray tooltip (`node: ok, operator: retrying`).

## 5. Protocol contract

### 5.1 Connect envelope

`connect` is a `req` whose `params` are:

```json
{
  "minProtocol": 4,
  "maxProtocol": 4,
  "client": { "id": "gateway-client", "version": "0.1.0",
              "platform": "win32", "deviceFamily": "windows",
              "mode": "ui", "displayName": "OpenClaw Shell" },
  "role": "operator",
  "scopes": ["operator.admin", "operator.pairing"],
  "caps": ["exec-approvals", "model-selection-policy", "chat-only-assistant-text"],
  "commands": [],
  "permissions": {},
  "auth": { "token": "…" },
  "locale": "en-US",
  "userAgent": "openclaw-shell/0.1.0",
  "device": { "id": "<sha256 hex>", "publicKey": "<b64url>",
              "signature": "<b64url>", "signedAt": 1795557373227,
              "nonce": "<from challenge>" }
}
```

Signed string (UTF-8), v3:

```
v3|{deviceId}|{clientId}|{clientMode}|{role}|{scopesCsv}|{signedAtMs}|{token}|{nonce}|{platform}|{deviceFamily}
```

v2 omits the trailing platform and device family:

```
v2|{deviceId}|{clientId}|{clientMode}|{role}|{scopesCsv}|{signedAtMs}|{token}|{nonce}
```

Rules:

- On each socket, wait for its own `connect.challenge`. Sign its nonempty
  `payload.nonce` and use its non-negative integer `payload.ts` as `signedAt`.
  Close on a missing or malformed challenge at the handshake deadline.
- Use v3 by default and honor an existing per-gateway `requiresV2Signature`
  hint. On `DEVICE_AUTH_SIGNATURE_EXPIRED`, reconnect once and sign a fresh
  challenge using the same version. Surface a repeated expiry or invalid
  signature with the gateway error code. Enable authenticated actions after `hello-ok`.
- Signature is Ed25519 over the payload, base64url without padding.
- `platform` and `deviceFamily` are lowercased before signing.

### 5.2 Node invoke

`node.invoke.request` carries `id`, `nodeId`, and `command`. Decode `paramsJSON`
when present and validate the arguments before dispatch. Echo the event's
`id` and `nodeId` in the result parameters. The enclosing RPC has its own ID.

```json
{ "type": "req", "id": "<new guid>", "method": "node.invoke.result",
  "params": { "id": "<event.id>", "nodeId": "<event.nodeId>", "ok": true,
              "payload": {} } }
```

Omit `error` on success. For malformed arguments, return `ok: false` and an
`error` object with `code` and `message` on the same invocation.
Streaming uses `node.invoke.progress` `{ invokeId, nodeId, seq, chunk }`;
`node.invoke.cancel` and `node.invoke.input` arrive as events. Cap concurrency
(8 in-flight) and reject with a typed error rather than dropping.

### 5.3 Chat

To confirm against the live gateway in Phase 0: `chat.history`, `chat.send`,
`chat.abort`, `chat.message.get`, `sessions.list`, `sessions.create`,
`sessions.delete`, `sessions.changed`. Inbound stream events to reduce:
`chat`, `session.message`, `session.tool`, `agent`, `agent.identity.changed`.
With `chat-only-assistant-text`, update the same assistant row for each `chat`
delta and final for a session and run. Reconcile the committed message with
that row when the transcript arrives.

The reducer is the only place that knows event shapes; the UI sees a flat
timeline of `{ id, role, blocks[], status, toolCalls[] }`. It is pure and
unit-tested with recorded frames, so protocol drift fails in tests rather than
in the window.

## 6. Profile and portability

### 6.1 Shell-owned setup — `state\gateway.json` + `state\identity.json`

First run without a companion profile (or **Change gateway** in Settings) uses
the shell key in `state\identity.json`, creating a 32-byte Ed25519 seed on first
use. The setup form stays open through pairing. An authenticated operator
`hello-ok` commits the chosen gateway to `state\gateway.json`.
A saved shell gateway takes precedence over the companion profile below. The
token is used as `auth.token`; `hello-ok.auth.deviceToken` rotations are still
saved in `state\config.json`. `Profile.saveGateway` validates `ws`/`wss`, refuses
embedded credentials, and never writes `%APPDATA%\OpenClawTray`. **Forget
gateway** calls `Profile.clearGateway`, drops the saved per-role tokens for that
shell gateway, and returns to setup; `state\identity.json` and any companion
profile remain.

When no shell gateway is saved, the existing profile is read in place.

### 6.2 Read (never write) — `%APPDATA%\OpenClawTray`

| File | Fields used |
| --- | --- |
| `settings.json` | `GatewayUrl`, `EnableNodeMode`, `Node*Enabled`, `AppTheme`, `ShowChat*` |
| `gateways.json` | `activeId`, per-gateway `url`, `sharedGatewayToken`, `requiresV2Signature`, `identityDirName` |
| `gateways\<id>\device-key-ed25519.json` | `PrivateKeyBase64`, `PublicKeyBase64`, `DeviceId`, `DeviceToken`, `NodeDeviceToken`, `Algorithm` |

Identity invariants:

- `DeviceId == sha256(rawPublicKey)` as lowercase hex — verified on the live file.
- Private key is a 32-byte Ed25519 seed; public key 32 bytes; both base64.
- Reuse as-is. **Never** generate a new key, **never** overwrite the token
  fields. A regenerated identity forces a fresh pairing approval on the gateway.

### 6.3 Write — beside the executable

```
.\state\gateway.json     gateway URL, token, friendly name (shell-owned setup)
.\state\identity.json    Ed25519 seed and public key for that gateway
.\state\config.json      chosen gateway id, UI prefs, capability toggles, tokens
.\state\shell.log        rotating, redacted
```

`settings.json` is **not** written, ever. The WinUI app does whole-file rewrites;
two writers would silently clobber each other. If the user later wants this app
to own the profile, that is an explicit, separate "take over" action that
copies a backup first — not part of v1.

### 6.4 Coexistence

Before opening or reopening the node socket, acquire a Windows named mutex
keyed by user, gateway and device ID so portable copies share ownership across
install folders. Hold it through node disconnect. Watch `OpenClawTray.exe`
start/exit events and check its current state when installing the watch.
While the old app runs, suspend node reconnect and close any existing node
socket. On exit, reevaluate the node toggle and acquire ownership before
reconnecting. Keep operator chat available and show the reason in the tray.

### 6.5 Network grants

The WS lives in TSX, so the gateway host must be granted in `nsh.json`.
`capabilities.network.hosts: ["*"]` lets setup reach the gateway the user
enters at runtime; pinning one host with `tools/configure.ts` remains possible
for a narrower build. A WebSocket GET is checked against that grant, and
plaintext `ws://` still needs per-host consent outside loopback.

Validate transport before either socket sends credentials. Default to
certificate-validated `wss://` or a loopback `ws://` endpoint forwarded through
an authenticated tunnel. The measured private-LAN `ws://` endpoint requires
explicit opt-in for that gateway and endpoint. A host grant alone grants no
such consent. A TLS failure stops the connection.

## 7. UI

Windows: `main` (chat, `kind: "normal"`, `defaultVisible: false`),
`tray` (`kind: "popup"`), `approvals` (`kind: "dialog"`), `logs` (`kind: "dialog"`).

Tray: `Tray.set({ icon, tooltip: "OpenClaw · node ok", menu, onClick })`; the
click gives `bounds`, so the popover opens under the icon. Menu: Open chat,
Node on/off, Approvals, Logs, Quit.

shadcn-nsh v0.10 is built against NSH v0.6.1 (installed: 0.6.0 → `nsh update`
first). Components to copy: `sidebar`, `message`, `message-scroller`, `bubble`,
`marker`, `trace`, `code-block`, `attachment`, `input-group`,
`button`, `dialog`, `toast`, `status`, `switch`, `badge`, `empty`, `skeleton`,
`spinner`, `separator`, `card`, `title-bar`.

Layout: narrow sidebar of sessions, scrollable message column, composer pinned
bottom. Tool calls render as `trace` rows (collapsed by default); streaming text
uses the pulsing caret; syntax-highlighted code as `code-block`.

### Window chrome (workspace rule)

One integrated header — branding, session title, window controls — with **no**
system caption above it. `nsh.json` sets `window.titleBar.style = "hidden"`;
the header uses shadcn-nsh `title-bar` and `desktop={{ windowDrag: true }}` for
drag, double-click maximize and right-click window menu. NSH keeps the resize
borders, shadow and rounded corners. This must be verified with a hidden-HWND
test (client/non-client geometry, hit tests, caption invisibility) plus an
offscreen screenshot — content screenshots alone do not prove the caption is
gone.

## 8. Capability tiers

| Tier | Commands | Default | Notes |
| --- | --- | --- | --- |
| A | `device.info`, `device.status`, `system.notify` | on | No user data touched; notify uses NSH notifications |
| B | `system.which`, `system.run.prepare`, `system.run` | opt-in | Direct host execution with a saved allowlist or explicit unrestricted access, 30 s timeout, output cap. **No sandbox.** |
| C | screen, camera, canvas, stt, tts, location, browser proxy, ollama | absent | Out of scope; not advertised at all |

Tier B is the honest equivalent of the old app's `Sandbox = Open` path minus
MXC. The Settings switch enables unrestricted remote commands. Turning it off
restores any saved allowlist or removes the three execution commands.

## 9. Performance budget

| Path | Budget | Method |
| --- | --- | --- |
| Cold start → tray icon | ≤ 150 ms | `nsh run --fps`, then packaged |
| Tray click → popover painted | ≤ 50 ms | frame timestamps in trace |
| Scroll, 2,000-message thread | p95 ≤ 16 ms | `--fps` monitor, release build |
| Streaming token → paint | ≤ 1 frame | signal update per batch |
| Idle CPU | ~0% | no polling; event-driven only |
| Private working set | ≤ 40 MB | NSH report baseline (~15 MB) + UI |

No polling loops. Reconnect uses exponential backoff with jitter, capped at 30 s,
and suspends while the machine is asleep (`Application`/power events).

## 10. Phases

**Phase 0 — protocol spike (0.5–1 d).** Exercise both gateway versions listed
above. Record the reported server and protocol versions with redacted fixtures.
*Exit:* Both roles reach `hello-ok` with separate challenges. Verify history
and one send through `chat` delta and final. Round-trip `device.status` and
validate the result against the tagged schema. Fixture tests cover delayed
challenges, signature expiry, malformed `paramsJSON`, and a remote plaintext
endpoint receiving zero credentials under default settings.

**Phase 1 — shell (2–3 d).** Tray, popover, tooltip state, reconnect/backoff,
single instance, portable state dir, old-app detection.
*Exit:* Meet the §9 startup and popover budgets. Launch two copies from
different folders and verify at most one shell owns the node. Start and stop
the old tray app while chatting and verify the shell yields and resumes the
node connection while the operator socket remains usable.

**Phase 2 — chat (3–5 d).** History, send, stream reduction, markdown, trace
rows, abort, keyboard (Enter/Shift+Enter, Ctrl+K palette, Escape).
*Exit:* Scroll at 60 fps with 2,000 messages. Replay a send through delta,
final and transcript commit and verify exactly one completed assistant row.

**Phase 3 — node + sessions (2–3 d).** Tier A/B registration, invoke dispatch,
tier B allowlist UI, sessions list/create/switch/delete, approvals dialog,
toasts.
*Exit: gateway sees the node; a `device.status` invoke round-trips; approval
dialog resolves.*

**Phase 4 — ship (1 d).** `tools/configure.ts`, `nsh package --target windows`,
zip, icon, `setLaunchAtLogin`, README. No Inno, no MSIX.

**Phase 5 — optional.** Rust-owned socket for arbitrary gateways; tracer for
nightly protocol drift.

Roughly **9–13 working days** for 0–4.

## 11. Risks

| Risk | Severity | Mitigation |
| --- | --- | --- |
| `chat.*` payload shapes differ from the C# assumptions | High | Phase 0 records real frames; reducer tests use them |
| Signature rejected | Medium | Use the existing gateway version hint, retry expiry with a fresh challenge, surface persistent failures |
| Duplicate node registration | High | §6.4 shared identity mutex and old-app lifecycle detection |
| Profile format changes upstream | Medium | Read defensively; missing fields → clear error, never write |
| shadcn-nsh component churn | Low | Files are vendored and owned; pinned registry |
| Host grant makes the zip gateway-specific | Medium | `configure.ts` at build; documented; Phase 5 escape hatch |
| Unverified cross-boundary event API in mixed apps | Low | Avoided: WS stays in TSX |
| Tier B exec is unsandboxed | High | Unrestricted access requires an explicit switch. The UI names the risk. Execution has output and time caps. |

## 12. Open questions

1. Should the chat socket stay connected when the window is closed (tray-only),
   or connect on demand? Default: connected, so notifications are timely.
2. Do we surface gateway allowlist errors inline in the node toggle, or only in
   Logs? Default: inline, copyable.
3. Is tier B (`system.run`) actually wanted, or should v1 ship tier A only? The
   spec assumes A on, B off.
## Chat compatibility record

| Profile | Pinned OpenClaw release | Shell policy |
| --- | --- | --- |
| Recorded deployment | `2026.10.8` at `dc2523e5a5c7a309517fd7fa834add938231d526` | Protocol 4. Qualify basic text and canonical history from source. Live hello, image reconstruction and reconnect Stop remain unverified. |
| Design target | `v2026.11.8` at `2d4ab292114df2ab9670c91c9b846f701c565bd7` | Protocol 4. Same basic coverage. The new exact abort physical-session fence is available in schema, but the end-to-end release gate remains open. |
| Unsupported or malformed | Unknown version, invalid features or missing operator scopes | Canonical history where the existing read path works. No verified image, recovery or Stop authority. |
| Scripted test | Synthetic operator, server namespace and physical session. Selected by explicit fixture injection. | Text plus PNG, exact consumed receipt, unique directly abortable active run, and exact-target terminal result. |

Source references below are paths relative to both pinned OpenClaw trees unless noted.

- `packages/gateway-protocol/src/version.ts` and `src/gateway/methods/core-descriptors.ts` define protocol 4 and operator method authorization. `chat.history` and `sessions.messages.subscribe` need `operator.read`, while `chat.send` and `chat.abort` need `operator.write`. `operator.admin` satisfies these method scopes. Advertisement records availability per authenticated hello. The live method and scope list was deliberately left unobserved.
- `packages/gateway-protocol/src/schema/logs-chat.ts`, `src/gateway/chat-attachments.ts` and `src/gateway/chat-attachment-policy.ts` admit base64 attachments with `type`, `fileName`, `mimeType` and `content`. The runtime detects MIME and can resize or offload images. The default byte limit is 20 MiB and depends on Gateway policy. The full WebSocket payload limit is 25 MiB (`src/gateway/server-constants.ts` in October, `src/gateway/payload-limits.ts` in November). A permissive attachment schema does not guarantee durable inline PNG data. Offloaded transcript media need separate rendering and authorization qualification.
- `src/gateway/server-methods/chat-send-session.ts` assigns the submitted key as `clientRunId`. The October `chat-send-handler.ts` and November `chat-send-input-dispatch.ts` can ACK `started` with that run ID and optional `messageSeq` derived from the active message position. That position is neither an event cursor nor a stable ID. Duplicate or pending requests can report `in_flight` or a queue result. Shell treats unrecognized post-handoff responses as uncertain and does not classify generic RPC errors as definitive non-admission.
- `chat-history-handler.ts` can query `inputRunIds`. A `consumed` receipt identifies `consumedByEventId` and the handler scopes lookup to the current physical session. Missing receipts, empty history, and pending or cancelled records leave admission uncertain. Both releases construct optional `auth.recoveryScope` in `src/gateway/server/ws-connection/connect-hello.ts` from principal and device, issued token, shared-auth generation and device, or device alone. Its presence does not establish a stable server namespace, boot or physical session identity. Shell does not use it to enable cross-connection adoption or replay.
- `chat-history-handler.ts` and `src/gateway/chat-inflight-snapshot.ts` can return empty-text activity and an optional `sessionAbortable` discriminator. October chooses the newest visible controller in `chat-abort.ts`. November chooses a visible RPC source in `chat-inflight-snapshot.runtime.ts`. A single projected run does not establish exhaustive coverage. Shell does not derive Stop authority from absent fields, a sidebar hint or streamed text.
- `chat-abort-handler.ts` separates exact-run requests from the no-run session branch. It checks route and requester authorization and can return `{ ok: true, aborted: false, runIds: [] }`. November also accepts `sessionId` with an exact run ID. Aborted chat events can carry an empty assistant payload. Full owner continuity, durable image projection and the pre-token abort race remain unqualified on both real profiles. The scripted tests use a deliberately narrower contract with matching session and run IDs.
- In both pins, `chat-send-reply-finalization.ts` broadcasts the appended assistant message or a fallback display payload. `chat-transcript-inject.ts` returns the append ID separately from that message, so a live final need not carry the canonical ID. `session-transcript-message.ts` projects a commit's `messageId` and `message.__openclaw.id`. Shell displays the completed live reply while requesting canonical history for an unlinked final. It reconciles rows by shared canonical ID or an unambiguous assistant run match, and keeps separate rows when identity is unknown.
