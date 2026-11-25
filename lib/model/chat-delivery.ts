import type { SendParams } from "../gateway/chat-protocol";

export const retentionMs = 60_000;

export type Delivery = {
  id: string;
  deadline: number;
  phase: "sending" | "uncertain" | "notSent" | "accepted" | "queued" | "unconfirmed";
  params?: SendParams;
  messageId?: string;
};

export function reserveDelivery(params: SendParams, now: number): Delivery {
  return { id: params.idempotencyKey, params, deadline: now + retentionMs, phase: "sending" };
}

export function settleDelivery(
  delivery: Delivery,
  phase: "uncertain" | "notSent" | "accepted" | "queued" | "unconfirmed",
  now: number,
  messageId?: string,
): Delivery {
  if (delivery.phase === "accepted" || (delivery.phase === "queued" && phase !== "accepted")) return delivery;
  if (phase === "accepted" || phase === "queued") {
    return { ...delivery, phase, params: undefined, messageId };
  }
  if (now >= delivery.deadline) {
    return { ...delivery, phase: delivery.phase === "notSent" || phase === "notSent" ? "notSent" : "unconfirmed", params: undefined };
  }
  return { ...delivery, phase };
}

export const blocksSend = (delivery: Delivery | undefined): boolean =>
  delivery?.phase === "sending" || delivery?.phase === "uncertain" || delivery?.phase === "queued";

export type RunFact =
  | { runId: string; phase: "active"; epoch: number; responding: boolean; route: boolean }
  | { runId: string; phase: "final" | "error" | "aborted" };

export function recordRun(previous: RunFact | undefined, fact: RunFact): RunFact {
  if (previous && previous.phase !== "active") return previous;
  if (fact.phase !== "active" || previous?.phase !== "active" || fact.epoch !== previous.epoch) return fact;
  return {
    ...fact,
    responding: previous.responding || fact.responding,
    route: previous.route || fact.route,
  };
}

export function stopTarget(
  runs: Iterable<RunFact>, delivery: Delivery | undefined, epoch: number | null,
): string | null {
  if (delivery?.phase !== "accepted" || epoch === null) return null;
  const active = [...runs].filter((run) => run.phase === "active" && run.epoch === epoch);
  const run = active[0];
  return active.length === 1 && run?.phase === "active" && run.route && run.runId === delivery.id ? run.runId : null;
}
