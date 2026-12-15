// The first-run card in the light look. `scripts/visual.sh` starts it on port
// 8800 with an empty %APPDATA%, so it is a clean machine's first run.
import { startVisualWindow } from "./visual-console-window";

startVisualWindow("light", { firstRun: true });
