// A ws:// address: the card asks for the unencrypted-host consent.
import { test } from "nsh/test";
import { openApp, openChangeGateway, shot } from "./lib";

test("the plaintext consent", async () => {
  const app = await openApp();
  await openChangeGateway(app);
  await app.type("label:Gateway address", "ws://gateway.example.com:18789");
  await app.waitFor("text:Allow unencrypted ws:// for gateway.example.com", { timeout: 30_000 });
  // Capture the on state too: a filled brand track with the knob at the right.
  await app.press("label:Allow unencrypted ws:// for gateway.example.com");
  await app.wait(150);
  await shot(app, "13-setup-plaintext.png");
}, 240_000);
