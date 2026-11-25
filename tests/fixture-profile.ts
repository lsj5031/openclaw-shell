import type { GatewayProfile } from "../lib/gateway/protocol";

export const fixtureProfile: GatewayProfile = {
  gatewayUrl: "wss://fixture.example.invalid",
  gatewayId: "fixture",
  friendlyName: "Fixture",
  isLocal: false,
  appDir: "",
  profileRoot: "",
  stateDir: "",
  deviceId: "",
  publicKey: "",
  requiresV2Signature: false,
  sharedGatewayToken: null,
  operatorToken: null,
  operatorScopes: null,
  nodeToken: null,
  nodeScopes: null,
  createdAt: null,
  settings: {},
};
