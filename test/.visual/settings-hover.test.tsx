// The settings button under the pointer: its hover face.
import { test } from "nsh/test";
import { openApp, openEmptyChat, shot } from "./lib";

test("a settings control under the pointer", async () => {
  const app = await openApp();
  await openEmptyChat(app);
  await app.press("label:Settings");
  await app.waitFor("id:settings-content", { timeout: 30_000 });
  await app.hover("text:Change gateway");
  await app.wait(250);
  await shot(app, "22-settings-hover.png", { hover: "text:Change gateway" });
}, 240_000);
