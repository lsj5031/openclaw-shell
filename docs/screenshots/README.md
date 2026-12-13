# Screenshots

The README's five pictures come from the app itself, on fixed demo data. One
command takes the whole set:

```sh
scripts/visual.sh
```

It starts the demo window in `tests/VisualConsoleFixture.tsx`, waits until it is
ready, then runs the flows in `test/.visual/` against that window, in order. Each
flow writes one full-window PNG at 1440 x 900 points (2880 x 1800 pixels at 2x):

```text
01-console.png           the app at rest, with the chat pane waiting
02-running-session.png   a session mid-run, its reply, and Stop
03-settings.png          the connection, remote commands, and shell access
04-first-run.png         the card that connects a gateway once
05-console-light.png     the app at rest again, in the light appearance
```

The fixture pins its appearance, so a picture never follows the machine's own
look: `tests/VisualConsoleFixture.tsx` starts the window dark, and
`tests/VisualConsoleLight.tsx` starts the same window light on port 8798.

`scripts/visual.sh running` takes one flow, and `scripts/visual.sh light` takes
the light picture. If a flow fails, the script puts the previous set back and
prints which flow stopped.

The fixture is a scripted operator socket in the test file: no gateway, no real
shell, no real names or paths, and no network. `test/.visual/` starts with a dot
on purpose, so `nsh test .` never enters it and the normal suite needs no
window. The window must be the demo fixture, not `nsh run App.tsx`: the app's
own window would show real state.

"Packaging" is a run the scripted gateway can stop, so the running picture shows
the normal Stop button. The flow sends a demo message, waits for the reply, then
re-opens the same chat: the gateway's history reports the run, which is what
makes Stop available.

Two views cannot be automated this way, and this is expected:

- A loading line that lives a few dozen milliseconds: every step waits for the
  app to be quiet, so it is gone before the picture.
- The middle frames of a transition: the step that starts it also waits for the
  landed state.
