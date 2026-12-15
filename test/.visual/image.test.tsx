// A transcript image: the inline picture in its message.
import { test } from "nsh/test";
import { openApp, openChat, shot } from "./lib";

test("an image in the transcript", async () => {
  const app = await openApp();
  await openChat(app, "Screenshot review", "The toolbar preview in both themes:");
  await app.waitFor("label:Enlarge toolbar-preview.png", { timeout: 30_000 });
  await shot(app, "25-image.png");
}, 240_000);
