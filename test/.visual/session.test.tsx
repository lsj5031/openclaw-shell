// A session with a real transcript: markdown, lists, and the day divider.
import { test } from "nsh/test";
import { openApp, openChat, shot } from "./lib";

test("a session transcript", async () => {
  const app = await openApp();
  await openChat(app, "Window tour", "Everything for a gateway chat");
  await shot(app, "05-session.png");
}, 240_000);
