// One transcript and composer column: both edges line up in one frame.
import { test } from "nsh/test";
import { openApp, openChat, shot } from "./lib";

test("transcript and composer share column edges", async () => {
  const app = await openApp();
  await openChat(app, "Window tour", "Everything for a gateway chat lives in this one window.");
  await shot(app, "32-column-edges.png");
}, 240_000);
