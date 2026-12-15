// The session search with no match: the empty line and its reset action.
import { test } from "nsh/test";
import { openApp, shot } from "./lib";

test("a search with no match", async () => {
  const app = await openApp();
  await app.type("label:Search sessions", "no such chat");
  await app.waitFor("text:No matching chats", { timeout: 30_000 });
  await shot(app, "07-search-empty.png");
}, 240_000);
