# Screenshots

The README's pictures come from the app itself, on fixed demo data. One command
takes the whole set:

```sh
scripts/visual.sh
```

It starts `tests/VisualConsoleFixture.tsx` in a window, waits until it is ready,
then runs the flows in `test/.visual/` against that window. Each flow writes one
full-window PNG at 1440 x 900 points (2880 x 1800 pixels at 2x):

```text
chat.png             the chat window: sessions, transcript, composer
running-session.png  a session with a run in progress
settings.png         the settings panel
first-run.png        first run: connect to your gateway
```

`scripts/visual.sh running` takes one flow. If a flow fails, the script puts the
previous pictures back and prints which flow stopped.

The fixture is a scripted operator socket in the test file: no gateway, no real
shell, no real names or paths, and no network. `test/.visual/` starts with a dot
on purpose, so `nsh test .` never enters it and the normal suite needs no
window. The window must be the demo fixture, not `nsh run App.tsx`: the app's
own window would show real state.

Two views cannot be automated this way, and this is expected:

- A loading line that lives a few dozen milliseconds: every step waits for the
  app to be quiet, so it is gone before the picture.
- The middle frames of a transition: the step that starts it also waits for the
  landed state.
