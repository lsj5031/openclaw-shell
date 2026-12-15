// The pointer on a session row: its hover face and preview tooltip.
import { test } from "nsh/test";
import { clearHover, openApp, openEmptyChat, shot } from "./lib";

test("a session row under the pointer", async () => {
  const app = await openApp();
  await openEmptyChat(app);
  await clearHover(app);
  await app.hover("label:Open Window tour");
  await app.wait(800);
  await shot(app, "18-row-hover.png", { hover: "label:Open Window tour", hoverWait: 800 });
}, 240_000);
