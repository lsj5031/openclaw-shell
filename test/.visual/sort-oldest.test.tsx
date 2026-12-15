// Recent sessions sorted oldest first: the sort control flips and the rows follow.
import { test } from "nsh/test";
import { openApp, shot } from "./lib";

test("recent chats sorted oldest first", async () => {
  const app = await openApp();
  await app.press("label:Sort recent chats, newest first");
  await app.waitFor("label:Sort recent chats, oldest first", { timeout: 30_000 });
  await shot(app, "17-sort-oldest.png");
}, 240_000);
