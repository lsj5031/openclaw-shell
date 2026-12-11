// A session with an active run: the Running group in the sidebar and its output.
import { test } from "nsh/test";
import { openApp, openChat, RUNNING, shot } from "./lib";

test("a session with a run in progress", async () => {
  const app = await openApp();
  await openChat(app, RUNNING, "The portable folder is ready:");
  await shot(app, "running-session.png");
}, 240_000);
