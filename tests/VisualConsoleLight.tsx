// The same demo window in the light look. `scripts/visual.sh` starts it on
// port 8799 and runs every console flow against it, so a light picture is the
// app's own light tokens and not a filter over the dark one.
import { startVisualWindow } from "./visual-console-window";

startVisualWindow("light");
