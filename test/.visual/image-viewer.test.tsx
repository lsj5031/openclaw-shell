// The image viewer: the transcript picture opened at full size.
import { test } from "nsh/test";
import { openApp, openChat, shot } from "./lib";

test("the image viewer open", async () => {
  const app = await openApp();
  await openChat(app, "Screenshot review", "The toolbar preview in both themes:");
  await app.waitFor("label:Enlarge toolbar-preview.png", { timeout: 30_000 });
  await app.press("label:Enlarge toolbar-preview.png");
  await app.waitFor("label:Close image viewer", { timeout: 30_000 });
  await shot(app, "26-image-viewer.png");
}, 240_000);
