// The chat without the session list: the transcript takes the whole window.
import { test } from "nsh/test";
import { clearHover, openApp, openChat, shot } from "./lib";

test("the sidebar collapsed", async () => {
  const app = await openApp();
  await openChat(app, "Window tour", "Everything for a gateway chat");
  await app.press("label:Collapse sidebar");
  await app.waitFor("label:Expand sidebar", { timeout: 30_000 });
  // The press leaves the pointer on the toggle; rest it on the title so the toggle is not photographed hovered.
  await clearHover(app);
  await shot(app, "08-sidebar-collapsed.png");
}, 240_000);
