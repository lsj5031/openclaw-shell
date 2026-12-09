// The app's look: WinUI 3, applied through the one theme switch the app has. Light and dark
// still follow the system, because the theme's tokens hold both appearances.

import { selectTheme } from "./theme";
import winui from "../../themes/winui";

selectTheme(winui);
