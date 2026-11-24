// Answers `node.invoke.request`. Tier A is always present; tier B commands are
// only advertised when the user turns them on, and are refused otherwise.

import { Notifications } from "nsh";
import { Profile } from "openclaw-shell/native";

import type { GatewaySocket } from "./socket";
import { actionPermission, type LocalAction } from "./protocol";

export interface InvokeEvent {
  id: string;
  nodeId: string;
  command: string;
  paramsJSON?: string;
  timeoutMs?: number;
}

const MAX_IN_FLIGHT = 8;
let inFlight = 0;

function parseParams(event: InvokeEvent): any {
  if (!event.paramsJSON) return {};
  if (event.paramsJSON.length > 131_072) throw new NodeError("INVALID_ARGS", "Invoke parameters too large");
  try {
    return JSON.parse(event.paramsJSON);
  } catch {
    throw new NodeError("INVALID_ARGS", "paramsJSON is not valid JSON");
  }
}

class NodeError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

async function execute(event: InvokeEvent, params: any, options: { tierB: boolean; allowlist: LocalAction[] }): Promise<unknown> {
  const { command } = event;
  switch (command) {
    case "device.info":
      return JSON.parse(Profile.deviceInfo());

    case "device.status": {
      const sections = Array.isArray(params.sections) ? params.sections : [];
      return JSON.parse(Profile.deviceStatus(JSON.stringify(sections)));
    }

    case "system.notify": {
      const title = typeof params.title === "string" ? params.title : "OpenClaw";
      const body = typeof params.body === "string" ? params.body : "";
      await Notifications.show({
        id: `openclaw-${crypto.randomUUID()}`,
        title,
        body,
      });
      return { sent: true };
    }

    default: {
      const denied = actionPermission(options, command, params);
      if (denied) throw new NodeError(denied, `Cannot authorize ${command}`);
      const timeout = event.timeoutMs ?? 30_000;
      if (!Number.isSafeInteger(timeout) || timeout <= 0) throw new NodeError("INVALID_ARGS", "Invalid invoke timeout");
      const budget = Math.min(timeout, params.timeoutMs ?? 30_000, 30_000);
      const result = JSON.parse(await Profile.invokeAction(command, event.paramsJSON ?? "{}", budget));
      if (result.error) throw new NodeError(result.error.code, result.error.message);
      if (command === "system.which") {
        const permitted = new Set(options.allowlist.map(action => action.executable));
        return { bins: Object.fromEntries(Object.entries(result.payload.bins).filter(([, path]) => permitted.has(path as string))) };
      }
      return result.payload;
    }
  }
}

export async function dispatchInvoke(
  socket: GatewaySocket,
  event: InvokeEvent,
  options: { tierB: boolean; allowlist: LocalAction[] },
): Promise<void> {
  if (!event?.id) return;
  if (inFlight >= MAX_IN_FLIGHT) {
    await settle(socket, event, undefined, {
      code: "BUSY",
      message: `All ${MAX_IN_FLIGHT} invoke slots are in use`,
    });
    return;
  }
  inFlight += 1;
  try {
    const params = parseParams(event);
    const payload = await execute(event, params, options);
    await settle(socket, event, payload, undefined);
  } catch (error) {
    const failure = error instanceof NodeError ? error : new NodeError("EXECUTION_FAILED", String(error));
    await settle(socket, event, undefined, { code: failure.code, message: failure.message });
  } finally {
    inFlight -= 1;
  }
}

async function settle(
  socket: GatewaySocket,
  event: InvokeEvent,
  payload: unknown,
  error: { code: string; message: string } | undefined,
): Promise<void> {
  try {
    await socket.request("node.invoke.result", {
      id: event.id,
      nodeId: event.nodeId,
      ok: error === undefined,
      ...(error ? { error } : { payload }),
    });
  } catch {
    /* the gateway closes the request; the log in state.ts records the failure */
  }
}
