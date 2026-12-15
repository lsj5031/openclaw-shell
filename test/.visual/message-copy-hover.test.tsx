// A message turn under the pointer: the copy control shows its hover face.
import { test } from "nsh/test";
import { openApp, openChat, shot } from "./lib";

test("the message copy control under the pointer", async () => {
  const app = await openApp();
  await openChat(app, "Window tour", "Give me the short tour of this window.");
  await app.hover("id:chat-turn-tour-2");
  await app.waitFor("label:Copy message", { timeout: 30_000 });
  await app.hover("id:chat-turn-tour-2 >> label:Copy message");
  await app.wait(200);
  await shot(app, "20-message-copy-hover.png", {
    hover: "id:chat-turn-tour-2 >> label:Copy message",
  });
}, 240_000);
