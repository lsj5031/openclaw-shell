// A visual fixture for the session sidebar: one unread, one running, one recent.
// Run `nsh run tests/SidebarFixture.tsx`; it uses no gateway or profile.

import { mount } from "nsh";

import { activeKey, sessions } from "../lib/state";
import { ChatWindow } from "../windows/ChatWindow";

const now = Date.now();
sessions.set([
  { key: "alpha", name: "Alpha needs you", updatedAt: now - 4 * 60 * 1000, isMain: false, hasActiveRun: false, unread: 2 },
  { key: "beta", name: "Beta build", updatedAt: now - 60 * 60 * 1000, isMain: false, hasActiveRun: true, unread: 0 },
  { key: "gamma", name: "Gamma notes", updatedAt: now - 26 * 60 * 60 * 1000, isMain: false, hasActiveRun: false, unread: 0 },
]);
activeKey.set("gamma");

mount(ChatWindow);
