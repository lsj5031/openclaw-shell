// Session search with matches: the filtered list keeps the matching rows.
import { test } from "nsh/test";
import { openApp, shot } from "./lib";

test("a search with matches", async () => {
  const app = await openApp();
  await app.type("label:Search sessions", "Build");
  await app.waitFor("label:Open Build notes", { timeout: 30_000 });
  await app.waitUntil(() => !app.shows("label:Open Window tour"), { timeout: 30_000 });
  await shot(app, "15-search-match.png");
}, 240_000);
