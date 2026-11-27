import type { SessionSummary } from "../state";

export type ApprovalReason = "Approval needed" | "Approval disconnected" | "Approval unverified";
export type AttentionReason = ApprovalReason | "Unread";
export type SessionGroup = {
  key: "attention" | "pinned" | "running" | "recent";
  label: string;
  rows: SessionSummary[];
};

export function attentionReason(session: SessionSummary, approvals: ReadonlyMap<string, ApprovalReason>): AttentionReason | undefined {
  return approvals.get(session.key) ?? (session.unread > 0 ? "Unread" : undefined);
}

export function groupSessions(
  sessions: readonly SessionSummary[],
  approvals: ReadonlyMap<string, ApprovalReason>,
  oldestFirst: boolean,
): SessionGroup[] {
  const attention: SessionGroup = { key: "attention", label: "Needs attention", rows: [] };
  const pinned: SessionGroup = { key: "pinned", label: "Pinned", rows: [] };
  const running: SessionGroup = { key: "running", label: "Running", rows: [] };
  const recent: SessionGroup = { key: "recent", label: "Recent", rows: [] };
  for (const session of sessions) {
    if (attentionReason(session, approvals)) attention.rows.push(session);
    else if (session.pinned) pinned.rows.push(session);
    else if (session.hasActiveRun) running.rows.push(session);
    else recent.rows.push(session);
  }
  attention.rows.sort((left, right) =>
    Number(approvals.get(right.key) === "Approval needed") - Number(approvals.get(left.key) === "Approval needed") ||
    Number(approvals.has(right.key)) - Number(approvals.has(left.key)) ||
    right.updatedAt - left.updatedAt);
  recent.rows.sort((left, right) => oldestFirst ? left.updatedAt - right.updatedAt : right.updatedAt - left.updatedAt);
  return [pinned, attention, running, recent];
}

export function filterSessions(groups: readonly SessionGroup[], input: string): SessionGroup[] {
  const query = input.trim().toLowerCase();
  return groups.map((group) => ({
    ...group,
    rows: !query ? group.rows : group.rows.filter((session) => {
      const text = group.key === "attention" || group.key === "recent"
        ? `${session.name} ${session.firstMessage ?? ""} ${session.preview ?? ""}`
        : session.name;
      return text.toLowerCase().includes(query);
    }),
  })).filter((group) => group.rows.length > 0);
}
