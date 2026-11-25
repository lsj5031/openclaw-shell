// The setup form's address rules, kept apart from the window so they can be
// tested without a native module.

import { transportProblem } from "./protocol";

/** A bare host (`gateway.example.com:18789`) gets `wss://`; a pasted URL is left alone. */
export function normalizeGatewayUrl(input: string): string {
  const value = input.trim();
  if (!value) return "";
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `wss://${value}`;
}

/** What is wrong with the address as a gateway endpoint, or `null`. */
export function gatewayUrlProblem(input: string, allowedPlaintext: string[] = []): string | null {
  const value = normalizeGatewayUrl(input);
  if (!value) return "Enter the gateway address.";
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return "Enter a valid gateway URL, such as wss://gateway.example.com:18789.";
  }
  if (parsed.protocol !== "ws:" && parsed.protocol !== "wss:") {
    return "Use a ws:// or wss:// gateway URL.";
  }
  if (!parsed.hostname) return "The gateway URL has no host.";
  if (parsed.username || parsed.password) {
    return "Remove the username and password from the URL; enter the gateway token separately.";
  }
  return transportProblem(value, allowedPlaintext);
}

/** The host an address points at, for the plaintext-consent record. */
export function gatewayHost(input: string): string | null {
  try {
    return new URL(normalizeGatewayUrl(input)).hostname;
  } catch {
    return null;
  }
}

/** Whether the address is plaintext and not loopback, so it needs explicit consent. */
export function needsPlaintextConsent(input: string): boolean {
  try {
    const parsed = new URL(normalizeGatewayUrl(input));
    return parsed.protocol === "ws:" &&
      !["localhost", "127.0.0.1", "::1", "[::1]"].includes(parsed.hostname);
  } catch {
    return false;
  }
}
