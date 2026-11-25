import assert from "node:assert/strict";
import test from "node:test";
import { historyMessages, prependHistoryPage } from "../lib/model/timeline.ts";

const filename = "Marine Life-A4.pdf";
const directory = "/work/exports/volume A";
const abbreviated = "/work/ex…ife-A4.pdf";
const nested = (seq, content, runId = "one") => ({
  role: "custom", customType: "openclaw.nested-tool.v1", display: true,
  __openclaw: { seq, runId, id: `record-${seq}` }, content,
});
const send = (seq = 17) => nested(seq, [{
  type: "toolCall", name: "message", arguments: { action: "send", media: abbreviated },
}]);
const listing = (seq = 8, dir = directory) => nested(seq, [
  { type: "toolCall", name: "exec", id: "listing", arguments: { command: `ls -1 '${dir}'` } },
  { type: "toolResult", toolCallId: "listing", content: [{ type: "text", text: filename }] },
]);
const reduce = (messages, sessionKey = "A", sessionId = "original") =>
  historyMessages({ sessionKey, sessionId, messages }, { historical: true, showThinking: false });
const pathOf = rows => rows[0].blocks[0].path;

test("joins both surviving path fragments to an intact PDF in a successful nested listing", () => {
  const record = listing();
  record.content[0].arguments.command = `root=Path('${directory}'); print([(p.name, p.stat().st_size) for p in root.glob('*.pdf')])`;
  record.content[1].content[0].text = `[('${filename}', 123)]`;
  assert.equal(pathOf(reduce([record, send()])), `${directory}/${filename}`);
  assert.equal(pathOf(reduce([send(), record])), `${directory}/${filename}`);
  assert.equal(pathOf(reduce([listing(8, "/different/dir"), send()])), abbreviated);
});

test("older pages resolve a visible reference and a conflicting older listing revokes that resolution", () => {
  const newer = reduce([send()]);
  const merged = prependHistoryPage(reduce([listing()]), newer);
  assert.equal(pathOf(merged), `${directory}/${filename}`);
  assert.equal(pathOf(newer), abbreviated);
  assert.equal(pathOf(prependHistoryPage(reduce([listing(7, "/work/exports/other")]), merged)), abbreviated);
  assert.equal(pathOf(reduce([listing(), listing(7, "/work/exports/other"), send()])), abbreviated);
});

test("recovery respects session, run, sequence, call identity and directory boundaries", () => {
  const newer = reduce([send()]);
  assert.equal(pathOf(prependHistoryPage(reduce([listing()], "B"), newer)), abbreviated);
  assert.equal(pathOf(prependHistoryPage(reduce([listing()], "A", "reset"), newer)), abbreviated);
  const otherRun = listing();
  otherRun.__openclaw.runId = "another";
  const unpaired = listing();
  unpaired.content[1].toolCallId = "different";
  const failed = listing();
  failed.content[1].isError = true;
  const traversal = listing(8, "/work/exports/../private");
  const recursive = listing();
  recursive.content[0].arguments.command = `ls -R '${directory}'`;
  const embedded = listing();
  embedded.content[1].content[0].text = `some prose mentions '${filename}'`;
  for (const record of [otherRun, unpaired, failed, traversal, recursive, embedded, listing(0), listing(18)]) {
    assert.equal(pathOf(reduce([record, send()])), abbreviated);
  }
});
