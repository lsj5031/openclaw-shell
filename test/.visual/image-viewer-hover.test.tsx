// The image viewer close control under the pointer.
import { test } from "nsh/test";
import { openApp, openChat, shot } from "./lib";

test("the image viewer close control under the pointer", async () => {
  const app = await openApp();
  await openChat(app, "Screenshot review", "The toolbar preview in both themes:");
  await app.waitFor("label:Enlarge toolbar-preview.png", { timeout: 30_000 });
  await app.press("label:Enlarge toolbar-preview.png");
  await app.waitFor("label:Close image viewer", { timeout: 30_000 });
  await app.hover("label:Close image viewer");
  await app.wait(200);
  await shot(app, "27-image-viewer-hover.png", { hover: "label:Close image viewer" });
}, 240_000);
