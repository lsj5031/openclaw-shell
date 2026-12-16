# Screenshots

The app's own pictures, taken on fixed demo data. One command takes the whole set:

```sh
scripts/visual.sh
```

It starts a dark demo window (`tests/VisualConsoleFixture.tsx`, port 8797), then a
light one (`tests/VisualConsoleLight.tsx`, port 8799), and runs all 29 console flows
in `test/.visual/` against both. It then starts a dark first-run window
(`tests/VisualSetupFixture.tsx`, port 8798) and a light one
(`tests/VisualSetupLight.tsx`, port 8800) with an empty `%APPDATA%`, and runs the
first-run flow (`04-first-run`) against both. That is 30 sets × 4 = 120 pictures,
from 60 flow runs.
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
01-console              app at rest, empty Scratchpad pane with session header, sidebar with "Show 2 more"
02-running-session      Packaging mid-run: progress bar, Waiting for the reply…, inline caret and Stop
03-settings             settings drawer below the title bar, whole-window scrim, scrolling body, one-line switch descriptions
04-first-run            clean machine's first-run card (no saved profile, no saved-gateway action)
05-session              Window tour transcript with session header: day divider, markdown, list markers, scroll chips
06-rich-content         fenced tsx code block with copy, and build.zip card with matching labelled Download and Copy buttons
07-search-empty         search with no match: one brand field ring, artwork, "No matching chats" and Reset filter
08-sidebar-collapsed    sidebar hidden, Window tour header and transcript full width
09-composer-draft       Scratchpad header, light hint, draft in the focused composer, Send enabled
10-hover-send           the pointer over the enabled Send button: lighter primary hover face
11-setup-change         setup reached from Settings, saved-profile subtitle and Use saved gateway
12-setup-filled         address, token and name typed on saved profile; neutral filled fields, focused Name ring
13-setup-plaintext      ws:// address asks for the unencrypted-host consent; switch on (brand track, knob right) above Connect
14-setup-error          Connect with no token: inline error under the token field, no far band
15-search-match         search with matches: matching "Build" in brand ink, the rest in foreground ink
16-more-sessions        recent sessions expanded with Keyboard audit revealed and Show less visible
17-sort-oldest          labelled Oldest sort button with its arrow; recent chats sorted oldest first
18-row-hover            a session row under the pointer: hover wash and titled preview tooltip beside the row (narrow flips above)
19-focus-ring           keyboard focus on a session row: 2px brand inset ring and titled preview tooltip (narrow flips above)
20-message-copy-hover   the message copy control under the pointer, beside the assistant name
21-tooltip-status       keyboard focus on the status label: endpoint tooltip to the right in the title bar
22-settings-hover       the Change gateway button under the pointer, visible hover face, whole-window scrim
23-settings-focus       keyboard focus ring on Close settings (28pt target plus slop)
24-tooltip-info         keyboard focus on the thinking info trigger: tooltip above the row inside the drawer, clear of switch and Connection
25-image                an inline PNG in the transcript with matching labelled Download and Copy buttons
26-image-viewer         the viewer open as one frame, image fitted at both widths, whole-window scrim, 28pt close target
27-image-viewer-hover   the image viewer close control under the pointer, larger hit area
28-approval             neutral approval card with warning border, Deny focused with brand ring, Allow once, no duplicate badge
29-setup-hover          saved-profile setup filled with enabled primary hover on Connect, neutral rest fields, Name ring
30-setup-busy           Connecting…: progress bar, Cancel and use saved gateway, disabled fields keeping real values in normal ink
```

`04-first-run.png` is the card of a window with **no saved profile**, so it needs a
window of its own. `11-setup-change.png`, `12-setup-filled.png`,
`13-setup-plaintext.png`, `14-setup-error.png`, `29-setup-hover.png` and
`30-setup-busy.png` are the setup card reached by **Change gateway** in the console
window: they keep the saved profile and its subtitle and action set, so every
setup-card picture except the first run is the same saved-profile case. `30` uses
the scripted socket handshake held open for `wss://gateway.example.com:18789`.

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
pictures; the approval card focuses **Deny** with a visible brand ring, giving the
keyboard path (Enter denies, Tab reaches Allow once). The scripted socket holds the
handshake open for `wss://gateway.example.com:18789` so `30-setup-busy` can
photograph the real Connecting… state.

The flows run in one window, so `openApp` resets the previous flow's search, draft,
sidebar (expands it), sort order, open viewer and setup card (pressing **Use saved
gateway** to leave setup) before it builds the next state, and `openChat` presses a
row again if the first press only dismissed a focused row's tooltip.
Without that reset, the search from `07-search-empty` hides every row from the next
flow (the reset presses the search field's Clear search button), the sort from
`17-sort-oldest` reorders later pictures, and the setup error from `14-setup-error`
would stay on the next setup card (the card clears it on any field change too).
`sidebar-collapsed` also moves the pointer off the toggle after the press (`clearHover`),
so 08 captures the toggle at rest rather than with its hover box.

The pointer-hover tooltip is captured in `18-row-hover` at both widths: the pointer
rests on Window tour and its tooltip (session name heading above the preview) opens
beside the row, to the right; near the bottom of the list the tooltip flips above the
row so it never covers the composer. The endpoint and settings-info tooltips use the
keyboard-focus path (`21`, `24`); the status label is focusable so its endpoint
tooltip reaches the right in the title bar, and the settings info tooltip opens above
its row inside the drawer, clear of Show thinking, its switch and Connection. Every
manual cell has a one-line reason in `docs/ui-checklist.md` and `docs/ui-review.md`.
