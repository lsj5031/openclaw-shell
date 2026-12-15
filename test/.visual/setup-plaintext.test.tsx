// A ws:// address: the card asks for the unencrypted-host consent.
import { test } from "nsh/test";
import { openApp, shot } from "./lib";

test("the plaintext consent", async () => {
  const app = await openApp();
  await app.waitFor("text:Connect to your gateway", { timeout: 30_000 });
  await app.type("label:Gateway address", "ws://gateway.example.com:18789");
  await app.waitFor("text:Allow unencrypted ws:// for gateway.example.com", { timeout: 30_000 });
  await shot(app, "13-setup-plaintext.png");
}, 240_000);
