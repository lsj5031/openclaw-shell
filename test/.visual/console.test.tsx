// The app at rest: sessions on the left, the chat pane waiting for one.
import { test } from "nsh/test";
import { openApp, openEmptyChat, shot } from "./lib";

test("the console at rest", async () => {
  const app = await openApp();
  // The app opens the last chat on start. The empty demo chat is the idle pane.
  await openEmptyChat(app);
  await shot(app, "01-console.png");
}, 240_000);
