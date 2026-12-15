# Screenshots

The app's own pictures, taken on fixed demo data. One command takes the whole set:

```sh
scripts/visual.sh
```

It starts a dark demo window (`tests/VisualConsoleFixture.tsx`, port 8797), then a
light one (`tests/VisualConsoleLight.tsx`, port 8799), and runs every console flow in
`test/.visual/` against both. It then starts a dark first-run window
(`tests/VisualSetupFixture.tsx`, port 8798) and a light one
(`tests/VisualSetupLight.tsx`, port 8800) with an empty `%APPDATA%`, and runs the
setup flows against both. Each flow writes two pictures per window: 1440 x 900 points
(2880 x 1800 pixels at 2x) and the app's narrow 760 x 520 (1520 x 1040 at 2x).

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
01-console              app at rest, empty Scratchpad pane, sidebar with "Show 1 more"
02-running-session      Packaging mid-run, "Responding", streamed reply and Stop
03-settings             the settings sheet: connection, remote commands, shell access
04-first-run            clean machine's first-run card (no saved profile)
05-session              Window tour transcript: day divider, markdown, list markers
06-rich-content         fenced tsx code block with copy, and build.zip artifact card
07-search-empty         search with no match and Reset filter
08-sidebar-collapsed    the sidebar hidden, transcript full width
09-composer-draft       a draft in the focused composer, Send enabled
10-hover-send           the pointer over the enabled Send button
11-setup-change         setup reached from Settings, with Retry existing profile
12-setup-filled         address, token and name typed, Connect enabled
13-setup-plaintext      ws:// address asks for the unencrypted-host consent
14-setup-error          Connect with no token: the destructive validation box
```

`04-first-run.png` is the card of a window with **no saved profile**, so it needs a
window of its own. `11-setup-change.png` is the setup card reached by **Change
gateway**; it keeps the saved profile and its retry button, so it runs in the console
window and is not the first-run picture.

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

The flows run in one window, so `openApp` resets the previous flow's search, draft,
sidebar and setup fields before it builds the next state. Without that reset, the
search from `07-search-empty` hides every row from the next flow, and the setup error
from `14-setup-error` leaks into the next setup card.

States the harness cannot reach are marked `manual` in `docs/ui-checklist.md` and
explained in `docs/ui-review.md`. They include the transient loading lines, the
middle of transitions, native menus and alert dialogs, the tray panel, gateway errors,
approvals, image attachments and file-system failures.
