import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { fixturePng, secondPng } from "../../tests/chat-recovery-peer.ts";

const loader = registerHooks({
  resolve(specifier, context, next) {
    return next(specifier === "./protocol" ? "./protocol.ts" : specifier, context);
  },
});
const { chatCapabilities, prepareSend, consumedUser, activeSnapshot, confirmedAbort } = await import("./chat-protocol.ts");
loader.deregister();

const hello = (version, methods = ["chat.history", "chat.send", "chat.abort", "sessions.messages.subscribe"]) => ({
  protocol: 4, server: { version, namespace: "fixture" }, features: { methods },
  auth: { role: "operator", scopes: ["operator.admin"], principal: "fixture" },
});

test("approval reconciliation requires a pinned release, advertised method and existing approval scope", () => {
  const method = "exec.approval.list";
  for (const release of ["2026.10.8", "2026.11.8"]) {
    const offered = hello(release, [method]);
    assert.equal(chatCapabilities(offered).approvalList, true);
    assert.equal(chatCapabilities({ ...offered, auth: { role: "operator", scopes: ["operator.approvals"] } }).approvalList, true);
    assert.equal(chatCapabilities({ ...offered, auth: { role: "operator", scopes: ["operator.read"] } }).approvalList, false);
    assert.equal(chatCapabilities(hello(release, [])).approvalList, false);
  }
  assert.equal(chatCapabilities(hello("other", [method])).approvalList, false);
});

test("pinned releases qualify PNG only with an entitled operator and chat.send", () => {
  for (const release of ["2026.10.8", "2026.11.8"]) {
    for (const scope of ["operator.admin", "operator.write", "operator.sessions.write"]) {
      const advertised = { ...hello(release), auth: { role: "operator", scopes: [scope] } };
      const capabilities = chatCapabilities(advertised);
      assert.equal(capabilities.images, true, `${release} ${scope}`);
      assert.equal(capabilities.text, true);
      assert.equal(capabilities.stop, false);
      assert.equal(capabilities.recoveryOwner, null);
      const attachment = { fileName: "fixture.png", mimeType: "image/png", content: fixturePng };
      assert.deepEqual(prepareSend(capabilities, "A", "submission", "PNG prompt", [attachment]).attachments,
        [{ type: "image", ...attachment }]);
    }
    assert.equal(chatCapabilities(hello(release, ["chat.history"])).images, false);
    assert.equal(chatCapabilities({ ...hello(release), protocol: 3 }).images, false);
    assert.equal(chatCapabilities({ ...hello(release), auth: { role: "node", scopes: ["operator.write"] } }).images, false);
    assert.equal(chatCapabilities({ ...hello(release), auth: { role: "operator", scopes: ["operator.read", "operator.sessions.read"] } }).images, false);
  }
  assert.equal(chatCapabilities(hello("other")).images, false);
  assert.equal(chatCapabilities(hello("2026.11.8-dev")).images, false);
  assert.equal(chatCapabilities({ ...hello("2026.10.8"), auth: { role: "operator", scopes: "operator.admin" } }).text, false);
  assert.equal(chatCapabilities(hello("shell-scripted")).images, false);
  assert.equal(chatCapabilities(hello("shell-scripted"), true).images, true);
  assert.equal(chatCapabilities(hello("shell-scripted"), true).stop, true);
  assert.equal(chatCapabilities(hello("shell-scripted", ["chat.history", "chat.send", "sessions.messages.subscribe"]), true).stop, false);
});

test("PNG bytes are canonicalized and only wire fields are serialized", () => {
  const image = { fileName: "fixture.png", mimeType: "image/png", content: fixturePng.replace(/=+$/, ""), id: "local", size: 70 };
  const capabilities = chatCapabilities(hello("shell-scripted"), true);
  assert.deepEqual(prepareSend(capabilities, "A", "key", " prompt ", [image]), {
    sessionKey: "A", idempotencyKey: "key", message: "prompt",
    attachments: [{ type: "image", fileName: "fixture.png", mimeType: "image/png", content: fixturePng }],
  });
  assert.equal(prepareSend(capabilities, "A", "other-key", "prompt", [{ ...image, content: secondPng }])
    .attachments[0].content, secondPng);
  assert.throws(() => prepareSend(capabilities, "A", "key", "", [{ ...image, content: "aW52YWxpZA==" }]), /valid PNG/);
  assert.throws(() => prepareSend(capabilities, "A", "key", "", [{ ...image, content: fixturePng.replace("ADpA", "ADpB") }]), /valid PNG/);
  assert.throws(() => prepareSend({ ...capabilities, maxPayload: 160 }, "A", "key", "", [image]), /size limit/);
});

test("only a unique consumed receipt and canonical user ID establish a commit", () => {
  const page = {
    inputReceipts: [{ runId: "submission", state: "consumed", consumedByEventId: "commit" }],
    messages: [{ id: "commit", role: "user" }, { id: "peer", role: "user" }],
  };
  assert.equal(consumedUser(page, "submission"), "commit");
  assert.equal(consumedUser(page, "peer"), null);
  assert.equal(consumedUser({ ...page, messages: [{ id: "commit", role: "assistant" }] }, "submission"), null);
  assert.equal(consumedUser({ ...page, messages: [page.messages[0], page.messages[0]] }, "submission"), null);
  assert.deepEqual(activeSnapshot({ inFlightRun: { runId: "run", text: "" } }), { runId: "run", text: "" });
  assert.equal(activeSnapshot({ inFlightRun: { runId: "run", text: "", sessionAbortable: true } }), null);
  assert.equal(confirmedAbort({ ok: true, aborted: true, runIds: ["successor"] }, "run"), false);
});
