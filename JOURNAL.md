# Development Journal

Running log of decisions, findings and verification for OpenClaw Shell.
Newest entry last. Secrets are never written here.

---

## 2026-11-25 — Bootstrap and protocol proof

### Toolchain

- Installed NSH was **0.6.0**; shadcn-nsh 0.10 targets **0.6.1**. Ran `nsh update`
  → `0.6.1 (2f51d86)`. User approved the upgrade.
- Scaffolded an NSH **mixed** app (`nsh init --template mixed`): TSX UI plus a
  Rust crate in the same process, no IPC.
- Installed shadcn-nsh with the `winui` theme, then vendored: `message`,
  `message-scroller`, `bubble`, `marker`, `trace`, `code-block`, `attachment`,
  `input-group`, `button`, `dialog`, `toast`, `status`, `switch`, `badge`,
  `empty`, `skeleton`, `spinner`, `separator`, `card`, `title-bar`.
- The registry's `npm add lucide` step failed (`spawnSync npm ENOENT`) even
  though npm is on PATH; installed `lucide@^1.66.0` manually. Icons resolve.
- Skipped `sidebar`: its 1,900-line fold/sheet machinery is more than a session
  list needs. The chat shell uses a plain scrollable list instead.

### Protocol probe (`tools/probe.mjs`)

Read-only: authenticates, lists sessions, fetches history. Never sends a
message and never writes the profile.

Three real bugs found and fixed, in order:

1. **Socket never opened.** `Conn.connect()` awaited `this.challenge` without
   calling `open()`. Fixed by opening lazily inside `connect()`.
2. **Public key sent as standard base64.** The profile stores
   `PublicKeyBase64` with `+`, `/` and `=`; the wire wants **base64url without
   padding**. Sending it raw made the gateway report
   `NOT_PAIRED: device identity changed`. Converting with
   `Buffer.from(b64,'base64').toString('base64url')` fixed it.
   *Consequence:* the approval click the user made during this window was for
   the malformed identity. Re-check pairing state after the next successful
   connect.
3. **Device token sent in the wrong field.** `auth.token` is the shared
   gateway secret; a per-device bearer goes in **`auth.deviceToken`**.
   The C# client's `DeviceTokenConnectCredential.FieldName` confirms this.

### Token recovery order

The shell tries, in order: its own saved token → profile device token → shared
gateway token. Any token returned in `hello-ok.auth.deviceToken` is saved to
`.\state\config.json`, **never** to the desktop app's device key file. That keeps
the old app's file untouched and still lets this app recover after a rotation.

### Confirmed wire shapes (gateway 2026.10.8, protocol 4)

- `hello-ok` → `{protocol, server:{version,buildId,bootId}, features:{methods[506],events[65],capabilities[41]}, auth:{method,role,scopes,deviceToken,issuedAtMs}, policy:{maxPayload,...}}`
- `sessions.list` → `{count,totalCount,sessions[100],defaults{model,modelProvider,...}}`; session rows carry `key`, `label`, `displayName`, `updatedAt`, `hasActiveRun`.
- `chat.history {sessionKey}` → `{sessionKey, sessionId, messages[131], activity[96], hasMore, totalMessages, deltaCursor, defaults, sessionInfo}`
- Message roles seen: `assistant` 51, `custom` 42, `toolResult` 27, `user` 11.
- Content blocks: `{type:"text",text}`, `{type:"thinking",thinking}`,
  `{type:"toolCall",id,name,arguments}`,
  `{type:"toolResult",toolCallId,toolName,isError,content,...}` — **and bare
  strings** (333 of them), which the reducer must accept.
- `chat.send` params are strict: `{sessionKey, message, idempotencyKey}`
  (+ optional `attachments`). `sessionId` and `text` are rejected.

### Design adjustments

- Operator socket authenticates with the shared token when the stored device
  token is stale; this is now the documented recovery path rather than a
  surprise.
- Token persistence lives in the shell's own state so the shared profile stays
  read-only, per §6.2 (writes are §6.3).

### Next

Implement Rust module (profile, Ed25519, mutex, process watch, exec), then the
TSX client/reducer/UI, then `nsh check` + `nsh test` + packaged build.

---

## 2026-11-25 — Native chrome, live UI, NSH layout traps

### Window chrome: verified, and how the test lied

`frame: "none"` + `titleBar: { style: "hidden", height: 44 }` gives a real
frameless window: client 2080×1440 at 200 % (1040×720 points), non-client height
**0 px**, `WS_CAPTION` **false**, `WS_THICKFRAME` **true**.

The first HWND runs failed for two unrelated reasons:

1. The test process was **DPI-unaware**. `GetClientRect` returned a virtualized
   1040×720 while the real client was 2080×1440, so the PNG captured only the
top-left quarter (which is why the header controls and the banner button looked
“missing”, and why every click landed at half its intended point). Fixed with
`SetProcessDpiAwarenessContext(PER_MONITOR_AWARE_V2)` **before** any window
call. Any future window test must do this first.
2. The installed tray app (`OpenClaw.Tray.WinUI.exe`, not `OpenClawTray.exe`)
   was running and holding the foreground, so real clicks went elsewhere.

The first version drove the controls with `mouse_event`. It was flaky (the
first press was spent activating the window, and a maximize animation could
swallow the next) and it hijacked the user's pointer. **Do not do that.** The
check now drives behaviour with window messages and never moves the cursor;
the hit tests are what prove the cells are the OS's own buttons.

With both fixed, `tools/hwnd-check` passes three runs in a row:

| Check | Result |
| --- | --- |
| Client / frame | 2080×1440, 0 px non-client |
| `WS_CAPTION` | absent |
| `WS_THICKFRAME` | present |
| Corner hit test | `HTTOPLEFT` (resize) |
| Empty header | `HTCAPTION` (drag, double-click maximize, snap layouts) |
| Settings label | `HTCLIENT` (still clickable) |
| Trailing cells | `HTMINBUTTON`, `HTMAXBUTTON`, `HTCLOSE` |
| Caption double-click (`WM_NCLBUTTONDBLCLK`) | window maximizes |
| Close (`WM_CLOSE`) | window hides to the tray |

This is stronger than the “app-drawn buttons hit `HTCLIENT`” assumption: the
header is a native caption for dragging, while the app’s `windowControl` views
are the OS’s own buttons. Do **not** “fix” the hit tests back to `HTCLIENT`.

`closeOnPress: false` means the app owns the close press. Nothing listened for
`closePress`, so close did nothing. `App.tsx` now listens and calls
`Window.get("main")?.hide()`; Quit stays in the tray menu.

### NSH layout: a growing child eats the row

A child with `flexGrow: 1` (or `flex: 1`) in a row is laid out to the window’s
edge, and **siblings after it are placed beyond the window** and clipped. This
is what hid “operator …”, “node …”, Settings and the caption cells behind the
branding, and the banner’s “Allow this host” behind the message text.

Fix: do not put a spacer before content. Group the trailing items in one row
and use `justifyContent: "space-between"`; for the composer, put Send/Stop
inside the input’s wrapper with `position: "absolute"` instead of a growable
sibling. `width: "100%"` on `TitleBar` and `flexWrap: "nowrap"` on the header
keep the row bounded.

### Reactivity: read signals in JSX, not in the body

`ChatWindow` did `const messages = timeline()` once. Sessions updated (their
reads are inside JSX) but history never appeared: 42 messages were reduced and
set, and the empty state stayed. All `timeline()` reads now happen inside JSX
(`Each of={timeline()}`, `when={timeline().some(...)}`).

A second live bug: `chosen` used `??` on `activeKey()`, which is `""`, not
null. `""` is not nullish, so the first `sessions.list` never opened a session.
Changed to `(current || null) ??`. History now opens on launch
(`chat.history · 42 rendered · 785 total · agent:main:main`).

### Transcript

Real history tool results often carry **no id** (separate `toolResult`
messages), and `custom` messages wrap a second copy under a prefixed id, so
most calls can never be matched. Historical calls without a match are now
“ok” (settled); only live ones stay “running”. Assistant turns use the
`ghost` bubble, so tool traces read as rows instead of blue boxes.

### Packaging and the firewall

Packaging recreates `.nsh/out/OpenClaw Shell` and drops `state\`, so the
consent/config written before `nsh package` is lost. Write state **after**
packaging. Windows shows a firewall prompt on first run of the exe; approve it
once and keep the folder path stable so the rule keeps matching. The app only
needs outbound access to the gateway.

### Verified end to end (packaged build)

- Operator `hello-ok` (server 2026.10.8, protocol 4) after the documented
  stale-token retry via the shared token; 100 sessions listed.
- Node yielded to the running installed app (`node idle`, reason in the tray
  panel) instead of fighting it for the node.
- Screenshots: `hwnd.png` (control-only state), `hwnd-live.png` (live gateway,
  transcript).

---

## 2026-11-25 — Companion removed; shell-owned setup; motion pass

### Removing the companion

- Backed up `%APPDATA%\OpenClawTray` before uninstalling **OpenClaw Companion
  2026.11.3** silently. The external gateway's identity, `gateways.json`, and
  node flags survived.
- The uninstaller's cleanup rewrote `settings.json` with a UTF-8 BOM; Rust's
  `serde_json` rejected it and a fresh launch showed *settings.json is not valid
  JSON*. `read_json` now strips a leading BOM, and a Rust test pins it. This is
  a real companion-uninstall bug, not a shell setup error.
- With the companion gone, the shell connected as operator and registered the
  node; the log shows `sessions.list`, `chat.history`, and `system.run`.

### First-run setup

- `state\gateway.json` stores the gateway URL/token and `state\identity.json`
  stores a generated Ed25519 seed; a saved shell gateway takes precedence over
  `%APPDATA%\OpenClawTray`. The companion profile is still read (never written)
  when setup has not run.
- `nsh.json` now grants `network.hosts: ["*"]`, so a packaged build can reach
  the gateway entered at runtime. Plaintext `ws://` outside loopback still needs
  explicit consent.
- The setup card handles URL normalization, token storage, plaintext consent,
  and the gateway's `waiting-approval` state (approve in the gateway's device
  pairing view). Settings has **Change gateway**.
- **Forget gateway** (shown for a shell-owned gateway) confirms, calls
  `Profile.clearGateway`, drops the saved tokens for that gateway, and returns
  to setup. It leaves `state\identity.json` and the companion profile alone.

### Motion

- Added `enter` and `animateLayoutOn` to `lib/ui/motion.tsx` (the latter from
  Spotish's NSH layout-animation pattern).
- Banner and composer attachments reveal with `Collapsible`; setup and tray
  entries fade/rise; the sidebar toggle and settings panel glide; article
  entrance, popovers, toasts, and dialogs keep their existing motion.
- Session rows now glide when their order changes (native layout animation),
  and a new turn fades/settles into the message list while older turns move
  aside. Both honor reduced motion.
- Composer spacing: the always-mounted attachment reveal kept the composer's
  old `gap` even when collapsed, leaving more space above the Send row than
  below. The gap now lives inside the reveal, so it appears only when the
  attachment strip is open.
- The setup form requires a token before writing `state\gateway.json`, and
  shows the identity path in the app's mono font rather than inline markup.

### Verified

- `nsh check` passed (one existing doc-comment warning); `npm test` 51/51;
  `cargo test` 12 passed (4 ignored).
- Latest packaged build; `state` restored after packaging. Live log:
  `profile loaded`, `operator ready`, `node ready`, `node registered · 6 commands`,
  `sessions.list` and `chat.history`; node invokes (`system.run.prepare` /
  `system.run`) still arrive after the restart.
- `tools/hwnd-check` with an empty `APPDATA` (no companion profile) reached the
  setup window, kept the native caption/resize/close behavior, and passed. It
  takes a `setup` argument to skip the chat header's Settings hit test, which
  does not apply when setup is showing. Run it with the live app closed: the
  single-instance guard otherwise leaves the isolated copy with no window.
- The portable package and zip are current; the `.iss` is written but the
  installer was not built because Inno Setup 6 is not installed.

## 2026-12-13 — Gateway release support follows the handshake

The chat gate was a hardcoded allowlist of Gateway releases, so each new release
needed a code change before the shell could send at all. `chatCapabilities` now
decides from `hello-ok` alone: protocol 4, an operator role, a named server
version, and an advertised `chat.send` under `operator.admin`, `operator.write`
or `operator.sessions.write`. The release string is a note. The probed builds are
2026.10.8, 2026.11.8 and 2026.12.10; the last is the registry `latest` and the
newest GitHub release, published 2026-12-12. A build that drops `chat.send` or
narrows the scopes still fails closed, and the scripted fixture keeps its own
rule: only the `shell-scripted` version with the explicit scripted flag
qualifies.

### Verified

- `npm test` 117/117; `cargo test` 24 passed, 4 ignored; `nsh check` and
  `nsh build` passed.
