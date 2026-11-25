import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const loader = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "./protocol") return next("./protocol.ts", context);
    return next(specifier, context);
  },
});

const { gatewayHost, gatewayUrlProblem, needsPlaintextConsent, normalizeGatewayUrl } =
  await import("./setup.ts");
loader.deregister();

test("a bare address defaults to wss and a full URL is kept", () => {
  assert.equal(normalizeGatewayUrl(" gateway.example.com:18789 "), "wss://gateway.example.com:18789");
  assert.equal(normalizeGatewayUrl("ws://192.168.1.164:18789"), "ws://192.168.1.164:18789");
  assert.equal(normalizeGatewayUrl(""), "");
});

test("setup accepts wss and loopback ws, and explains everything else", () => {
  assert.equal(gatewayUrlProblem("wss://gateway.example.com:18789"), null);
  assert.equal(gatewayUrlProblem("ws://127.0.0.1:18789"), null);
  assert.match(gatewayUrlProblem("https://gateway.example.com"), /ws:\/\/ or wss:\/\//);
  assert.match(gatewayUrlProblem("wss://user:secret@gateway.example.com"), /username and password/);
  assert.match(gatewayUrlProblem("ws://192.168.1.164:18789"), /not allowed yet/);
  assert.equal(gatewayUrlProblem("ws://192.168.1.164:18789", ["192.168.1.164"]), null);
});

test("plaintext consent is needed only off loopback", () => {
  assert.equal(needsPlaintextConsent("ws://192.168.1.164:18789"), true);
  assert.equal(needsPlaintextConsent("ws://localhost:18789"), false);
  assert.equal(needsPlaintextConsent("wss://192.168.1.164:18789"), false);
});

test("the host is the URL's hostname", () => {
  assert.equal(gatewayHost("192.168.1.164:18789"), "192.168.1.164");
  assert.equal(gatewayHost("wss://gateway.example.com/path"), "gateway.example.com");
  assert.equal(gatewayHost("not a url"), null);
});
