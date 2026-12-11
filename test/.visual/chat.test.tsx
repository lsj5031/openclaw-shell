// The main window: sessions on the left, one session's transcript, the composer.
import { test } from "nsh/test";
import { CHAT, openApp, openChat, shot } from "./lib";

test("the chat window", async () => {
  const app = await openApp();
  await openChat(app, CHAT, "Everything for a gateway chat lives in this one window.");
  await shot(app, "chat.png");
}, 240_000);
