// The window the README's first-run picture shows: no saved profile, so the
// app opens on the setup card. `scripts/visual.sh` starts it on port 8798.
import { startVisualWindow } from "./visual-console-window";

startVisualWindow("dark", { firstRun: true });
