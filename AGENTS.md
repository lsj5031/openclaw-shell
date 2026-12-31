# AGENTS.md

Read this before you change anything here. It says what the repo is, how it is
laid out, and how work lands. `README.md` is for the app's users, not for you.

## What this is

OpenClaw Shell is a portable Windows desktop client for a remote OpenClaw
gateway: one window, native chat, no WebView2 and no installer. The UI is TSX
rendered by NSH (Direct2D/DirectWrite on Windows), and a Rust crate beside it
owns the device identity, Ed25519 signing, portable state and optional remote
command execution.

Run the development build from the repo root:

    nsh run

`node tools/package.ts` builds the portable zip in `.nsh\build\`.

## Layout

- `App.tsx`, `components/` — the window, its screens and the start-up timer.
- `src/` — the Rust crate: profile storage, signing, state files, Tier B
  actions.
- `lib/gateway/` — the wire. `protocol.ts` holds `PROTOCOL` (4) and the connect
  frames, `socket.ts` the handshake and reconnect, `chat-protocol.ts` what a
  `hello-ok` allows, `node.ts` the node commands, `setup.ts` the setup form.
- `lib/state.ts`, `lib/model/`, `lib/ui/` — app state, the timeline reducer, and
  the theme, motion and control primitives.
- `tests/` — reducer and gateway tests (`*.test.mjs`) plus the fixtures they
  import. `*.test.tsx` in the repo root are NSH UI tests; `nsh test` runs those
  headless.
- `tools/` — `version.ts` (the only version source is `version.json`),
  `package.ts`, `probe.mjs`, `hwnd-check`, and their tests.
- `JOURNAL.md` — dated decisions and what was verified. Read it before you
  argue for a change that was already settled.
- `DESIGN.md` — the WinUI 3 theme spec: tokens, typography, motion, component
  rules.

## Checks

Green means all four pass, run from the repo root:

    npm test          # 117 pass, 0 fail, 0 skipped
    cargo test        # 24 passed, 4 ignored
    nsh check         # type check plus cargo check; exit 0
    nsh build         # bundle, Rust crate, bytecode; exit 0

`nsh check` prints three warnings today. One names `Profile.openArtifactPdf` and
`Profile.saveArtifactPdf` as exports without a doc comment. It is old; do not
fix it inside an unrelated change.

The counts above are from 2026-12-13. If you add a test, the count moves; say so
in the commit body.

For UI changes, run
`node D:/Code/nsh-devtools/bin/nsh-devtools.mjs lint . --entry App.tsx --size
1040x720` first, then follow `D:/Code/nsh-devtools/docs/ui-self-review.md`: look at the real window at
wide and narrow sizes, check first load, dialogs, empty/error/pending/retry
states and every reachable control. The report names the screens and states you
looked at; tests and lint alone, or your own "looks fine", are not a finished
review.

## Gateway rule

Qualify a Gateway by its handshake, never by a version allowlist.
`chatCapabilities` in `lib/gateway/chat-protocol.ts` accepts a `hello-ok` that
reports protocol 4, an operator role, a named server version, an advertised
`chat.send`, and an `operator.admin`, `operator.write` or
`operator.sessions.write` scope. The release string is a note, not a gate.
A new OpenClaw release must work with no code change here. If one does not,
fix the capability check; do not add a version to a list.

## Process

- Commit in the existing style: a short imperative subject, then a paragraph
  that says why. Read `git log` before you write one.
- Push straight to `main`. No branches and no pull requests.
- No AI attribution of any kind: no `Co-Authored-By`, no "Generated with", no
  tool or assistant name in a commit message or in a file you write.
- Keep a change to what it is for. Do not fold a toolchain workaround into a
  product change.
