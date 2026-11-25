import assert from "node:assert/strict";
import test from "node:test";
import { blocksSend, recordRun, reserveDelivery, settleDelivery, stopTarget } from "../lib/model/chat-delivery.ts";
import { applyChatEvent, commitMessage, historyMessages, prependHistoryPage, upsert } from "../lib/model/timeline.ts";

const params = { sessionKey: "A", idempotencyKey: "owned", message: "same text" };
const active = { runId: "owned", phase: "active", epoch: 2, responding: false, route: true };

test("unknown delivery reserves once, expires bytes and settles only with positive evidence", () => {
  const reserved = reserveDelivery(params, 0);
  const uncertain = settleDelivery(reserved, "uncertain", 5);
  assert.equal(blocksSend(uncertain), true);
  assert.equal(uncertain.params, params);
  const expired = settleDelivery(uncertain, "unconfirmed", 60_000);
  assert.equal(blocksSend(expired), false);
  assert.equal(expired.params, undefined);
  const accepted = settleDelivery(expired, "accepted", 60_001, "canonical");
  assert.equal(accepted.messageId, "canonical");
  assert.equal(settleDelivery(accepted, "uncertain", 60_002), accepted);
  assert.equal(settleDelivery(reserved, "notSent", 5).params, params);
});

test("textless Stop requires a single proven run in the current epoch", () => {
  const pending = reserveDelivery(params, 0);
  const accepted = settleDelivery(pending, "accepted", 10);
  assert.equal(stopTarget([active], pending, 2), null);
  assert.equal(stopTarget([active], accepted, 1), null);
  assert.equal(stopTarget([active], accepted, 2), "owned");
  assert.equal(stopTarget([active, { ...active, runId: "peer" }], accepted, 2), null);
  const stopped = recordRun(active, { runId: "owned", phase: "aborted" });
  assert.equal(recordRun(stopped, active), stopped);
  assert.equal(recordRun(stopped, { runId: "owned", phase: "final" }), stopped);
  assert.equal(stopTarget([stopped], accepted, 2), null);
});

test("canonical IDs preserve same-text peers and richer artifact blocks", () => {
  const opts = { showThinking: false };
  const row = (id, content) => ({ id, role: "user", timestamp: 1, content });
  const original = historyMessages({ messages: [row("peer", "same"), row("owned", [
    { type: "text", text: "same" }, { type: "image", data: "png", mimeType: "image/png" },
  ])] }, opts);
  const merged = commitMessage(original, { message: row("owned", "same") }, opts);
  assert.equal(merged.length, 2);
  assert.equal(merged[0], original[0]);
  assert.deepEqual(merged[1].blocks, original[1].blocks);
  assert.equal(historyMessages({ messages: [row("peer", "same"), row("owned", "same"), row("owned", "same")] }, opts).length, 2);
  const live = applyChatEvent(merged, { runId: "new", state: "delta", text: "reply" }, opts);
  const committed = upsert(live, { id: "saved", canonicalId: "saved", runId: "new", role: "assistant", ts: 2, blocks: [{ kind: "text", text: "reply" }] });
  assert.equal(committed.at(-1).id, "live-new");
  assert.equal(applyChatEvent(merged, { runId: "other", state: "aborted" }, opts), merged);
});

test("an unlinked final cannot choose between distinct canonical rows with the same run ID", () => {
  const opts = { showThinking: false };
  const reply = { role: "assistant", content: "same reply", timestamp: 100 };
  const runId = "shared-run";
  const history = historyMessages({ messages: ["answer", "peer"].map((id) => ({ ...reply, id, runId })) }, opts);
  const final = { runId, state: "final", message: reply };
  const live = applyChatEvent([], final, opts);
  for (const merged of [prependHistoryPage(history, live), applyChatEvent(history, final, opts)]) {
    assert.deepEqual(merged.map(({ canonicalId }) => canonicalId), ["answer", "peer", undefined]);
    assert.equal(merged[2].streaming, false);
  }
});
