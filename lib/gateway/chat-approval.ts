export type ChatApprovalDecision = "allow-once" | "deny";

export type ChatApprovalRequest = Readonly<{
  id: string;
  key: string;
  sessionId?: string;
  details: string;
  expiresAt: number;
  decisions: readonly ChatApprovalDecision[];
}>;

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function decisionList(value: unknown): value is ("allow-once" | "allow-always" | "deny")[] {
  return Array.isArray(value) && value.every((entry) =>
    entry === "allow-once" || entry === "allow-always" || entry === "deny");
}

export function parseChatApproval(value: unknown): { id: string; approval?: ChatApprovalRequest } | undefined {
  const row = record(value);
  const id = text(row?.id);
  const request = record(row?.request);
  const createdAt = row?.createdAtMs;
  const expiresAt = row?.expiresAtMs;
  if (!id || !request || (row?.approvalKind !== undefined && row.approvalKind !== "exec") ||
    typeof createdAt !== "number" || !Number.isSafeInteger(createdAt) ||
    typeof expiresAt !== "number" || !Number.isSafeInteger(expiresAt) || expiresAt < createdAt) return;

  if (request.sessionKey === null) return { id };
  const key = text(request.sessionKey);
  const plan = record(request.systemRunPlan);
  const command = text(request.command) ?? (request.host === "node" ? text(plan?.commandText) : undefined);
  if (!key || !command) return;
  const preview = text(request.commandPreview) ?? (request.host === "node" ? text(plan?.commandPreview) : undefined);
  const args = plan?.argv ?? request.commandArgv;
  const allowed = request.allowedDecisions;
  const unavailable = request.unavailableDecisions;
  const decisions: ChatApprovalDecision[] = [];
  if (decisionList(allowed) && (unavailable === undefined || decisionList(unavailable))) {
    for (const decision of ["allow-once", "deny"] as const) {
      if (allowed.includes(decision) && !unavailable?.includes(decision)) decisions.push(decision);
    }
  }
  const details = [
    command, preview !== command ? preview : undefined,
    Array.isArray(args) && args.every((arg) => typeof arg === "string") ? JSON.stringify(args) : undefined,
    text(request.cwd), text(request.host), text(request.nodeId), text(request.warningText),
    record(request.scope) ? JSON.stringify(request.scope) : undefined,
  ].filter(Boolean).join("\n");
  return { id, approval: { id, key, sessionId: text(request.sessionId), details, expiresAt, decisions } };
}

export function parseChatApprovalSnapshot(value: unknown): ChatApprovalRequest[] | undefined {
  if (!Array.isArray(value)) return;
  const ids = new Set<string>();
  const approvals: ChatApprovalRequest[] = [];
  for (const row of value) {
    const entry = parseChatApproval(row);
    if (!entry || ids.has(entry.id)) return;
    ids.add(entry.id);
    if (entry.approval) approvals.push(entry.approval);
  }
  return approvals;
}
