# Screenshots

The app's own pictures, taken on fixed demo data. One command takes the whole set:

```sh
scripts/visual.sh
```

It starts a dark demo window (`tests/VisualConsoleFixture.tsx`, port 8797), then a
light one (`tests/VisualConsoleLight.tsx`, port 8799), and runs all 24 console flows
in `test/.visual/` against both. It then starts a dark first-run window
(`tests/VisualSetupFixture.tsx`, port 8798) and a light one
(`tests/VisualSetupLight.tsx`, port 8800) with an empty `%APPDATA%`, and runs the
six setup flows against both. That is 30 sets × 4 = 120 pictures, from 60 flow runs.
Each flow writes two pictures per window: 1440 x 900 points (2880 x 1800 pixels at
2x) and the app's narrow 760 x 520 (1520 x 1040 at 2x).

Every set has four files:

```text
NAME.png                 dark, 1440 x 900
NAME-light.png           light, 1440 x 900
NAME-narrow.png          dark, 760 x 520
NAME-narrow-light.png    light, 760 x 520
```

The four README pictures keep their names, so `README.md` needs no change:

```text
01-console.png           the app at rest, with the chat pane waiting
02-running-session.png   a session mid-run, its reply, and Stop
03-settings.png          the settings sheet over the empty chat
04-first-run.png         the card that connects a gateway once
```

The full set, in product-demo order:

```text
01-console              app at rest, empty Scratchpad pane, sidebar with "Show 2 more"
02-running-session      Packaging mid-run, "Responding", streamed reply and Stop
03-settings             the settings sheet below the title bar: connection, remote commands, shell access
04-first-run            clean machine's first-run card (no saved profile)
05-session              Window tour transcript: day divider, markdown, list markers, chips in reserved bands
06-rich-content         fenced tsx code block with copy, and build.zip card with Download (secondary) and Copy (ghost)
07-search-empty         search with no match: artwork, "No matching chats" and Reset filter
08-sidebar-collapsed    the sidebar hidden, transcript full width
09-composer-draft       a draft in the focused composer, Send enabled
10-hover-send           the pointer over the enabled Send button
11-setup-change         setup reached from Settings, with Use saved gateway
12-setup-filled         address, token and name typed, Connect enabled
13-setup-plaintext      ws:// address asks for the unencrypted-host consent
14-setup-error          Connect with no token: the destructive validation box
15-search-match         search with matches: Results heading and highlighted term
16-more-sessions        recent sessions expanded with Show more
17-sort-oldest          recent chats sorted oldest first
18-row-hover            a session row under the pointer: hover wash only and preview-only tooltip beside the row
19-focus-ring           keyboard focus on a session row: ring and preview-only tooltip (narrow flips it above the row)
20-message-copy-hover   the message copy control under the pointer, beside the assistant name
21-tooltip-status       keyboard focus on the status label: endpoint tooltip
22-settings-hover       the Change gateway button under the pointer, with its visible hover face
23-settings-focus       keyboard focus ring on Close settings
24-tooltip-info         keyboard focus on the thinking info trigger: one-line tooltip below the trigger, inside the sheet
25-image                an inline PNG in the transcript with its file actions
26-image-viewer         the image viewer open, the picture fitted inside its dialog card
27-image-viewer-hover   the image viewer close control under the pointer
28-approval             gateway execution approval card and the approval row
29-setup-hover          the Connect button under the pointer
30-setup-busy           Connecting…: disabled fields and disabled Connect, the button carrying the busy state
```

`04-first-run.png` is the card of a window with **no saved profile**, so it needs a
window of its own. `11-setup-change.png` is the setup card reached by **Change
gateway**; it keeps the saved profile and its Use saved gateway button, so it runs in the console
window and is not the first-run picture. `29-setup-hover.png` and
`30-setup-busy.png` run in the first-run window.

The fixture pins its appearance before it mounts. The dark and light pictures are
separate windows for that reason: a runtime `setColorScheme` cannot change a pinned
fixture, and the first attempt at a light capture produced a dark picture (and a
byte-identical narrow light file). The flow names each picture from the window's own
root background token, so a picture is labelled light only when the light tokens were
really painted. `app.setColorScheme` and the environment are not used for this.

`scripts/visual.sh running` takes one flow for a focused re-shoot. A single-flow run
replaces the set with that flow's pictures; run the whole set to restore the rest. If
a flow fails, the script puts the whole previous set back and prints which flow
stopped.

The keyboard-focus flows (`focus-ring`, `tooltip-status`, `settings-focus`,
`tooltip-info`) need the demo window to be the foreground window: Windows delivers
Tab traversal only to the active window. For each of those flows the script runs
`scripts/focus-window.ps1`, which brings the demo window titled "OpenClaw Shell" to
the front and holds it there while the flow runs. The flow waits for that focus and
asserts its focused state appeared (the preview tooltip, the endpoint tooltip, the
hint, or Enter closing the sheet from the focused Close control); a failed attempt
is retried before the whole set would be restored.

The fixture is a scripted operator socket in the test file: no gateway, no real
shell, no real names or paths, and no network. `test/.visual/` starts with a dot on
purpose, so `nsh test .` never enters it and the normal suite needs no window. The
window must be the demo fixture, not `nsh run App.tsx`: the app's own window would
show real state.

"Packaging" is a run the scripted gateway can stop, so the running picture shows the
normal Stop button. The flow sends a demo message, waits for the reply, moves the
pointer off the row (its tooltip would take the next press), then re-opens the same
chat: the gateway's history reports the run, which is what makes Stop available. Its
transcript is short enough to fit the window, so no bubble is cut at the edge.

"Screenshot review" is a seventh recent session with one assistant message that
carries an inline PNG (`toolbar-preview.png`); `25-image` shows it in the transcript
and `26`/`27` show the viewer. Opening "Scratchpad" in `28-approval` makes the
scripted gateway emit one `exec.approval.requested` event for "Keyboard audit", so
the attention row and the approval card appear without affecting the earlier
pictures. In the first-run window, the fixture holds the socket handshake open for
`wss://gateway.example.com:18789` so `30-setup-busy` can photograph the real
Connecting… state.

The flows run in one window, so `openApp` resets the previous flow's search, draft,
sidebar (expands it), sort order, open viewer and setup fields before it builds the next state,
and `openChat` presses a row again if the first press only dismissed a focused
row's tooltip.
Without that reset, the search from `07-search-empty` hides every row from the next
flow (the reset presses the search field's Clear search button), the sort from
`17-sort-oldest` reorders later pictures, and the setup error from `14-setup-error`
would stay on the next setup card (the card clears it on any field change too).
`sidebar-collapsed` also moves the pointer off the toggle after the press (`clearHover`),
so 08 captures the toggle at rest rather than with its hover box.

The pointer-hover tooltip is captured in `18-row-hover` at both widths: the pointer
rests on Window tour and its preview-only tooltip opens beside the row, to the right;
near the bottom of the list the tooltip flips above the row so it never covers the
composer (the row title stays in the row, never in the tooltip). The
endpoint and settings-info tooltips use the keyboard-focus path (`21`, `24`); the
status label is focusable so its endpoint tooltip is reachable from the keyboard, and
the settings info tooltip opens below its trigger inside the sheet. Every manual cell
has a one-line reason in `docs/ui-checklist.md` and `docs/ui-review.md`.
