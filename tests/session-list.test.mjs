import assert from "node:assert/strict";
import test from "node:test";
import { attentionReason, filterSessions, groupSessions } from "../lib/model/session-list.ts";

const session = (key, updatedAt, extra = {}) => ({
  key, name: key, updatedAt, isMain: false, hasActiveRun: false, unread: 0, ...extra,
});

test("attention follows current reasons even for pinned or running chats", () => {
  const rows = [
    session("running", 40, { hasActiveRun: true }),
    session("review", 30, { pinned: true, hasActiveRun: true }),
    session("unread", 35, { unread: 1 }),
    session("ordinary", 10),
  ];
  for (const reason of ["Approval needed", "Approval disconnected", "Approval unverified"]) {
    const approvals = new Map([["review", reason]]);
    const attention = groupSessions(rows, approvals, false).find((group) => group.key === "attention");
    assert.deepEqual(attention.rows.map((row) => [row.key, attentionReason(row, approvals)]), [
      ["review", reason], ["unread", "Unread"],
    ]);
  }
  const read = rows.map((row) => ({ ...row, unread: 0 }));
  const cleared = filterSessions(groupSessions(read, new Map(), false), "");
  assert.deepEqual(cleared.map(({ key, rows }) => [key, rows.map((row) => row.key)]), [
    ["pinned", ["review"]], ["running", ["running"]], ["recent", ["unread", "ordinary"]],
  ]);
});

test("recent filters loaded preview matches beyond the first five, in sorted order", () => {
  const rows = Array.from({ length: 9 }, (_, index) =>
    session(`Session ${index}`, 100 - index, index >= 6 ? { preview: "Cutover" } : {}));
  for (const [oldestFirst, order] of [[false, [6, 7, 8]], [true, [8, 7, 6]]]) {
    const matches = filterSessions(groupSessions(rows, new Map(), oldestFirst), " cutOVER ");
    assert.deepEqual(matches.map((group) => [group.key, group.rows.map((row) => row.key)]), [
      ["recent", order.map((index) => `Session ${index}`)],
    ]);
  }
  assert.equal(rows[0].key, "Session 0");
});
