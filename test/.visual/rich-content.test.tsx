// A reply with a fenced code block and an artifact card: the two rich parts
// the transcript can draw besides prose.
import { test } from "nsh/test";
import { openApp, openChat, shot } from "./lib";

test("code and an artifact", async () => {
  const app = await openApp();
  await openChat(app, "Build notes", "Here is the script");
  await app.waitFor("text:build.zip", { timeout: 30_000 });
  await shot(app, "06-rich-content.png");
}, 240_000);
