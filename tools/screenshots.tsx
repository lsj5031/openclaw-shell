// A screenshot entry: the real chat window on fixture data, opened by `nsh test` with steps on
// standard input. Not part of the test suite.

import { mount } from "nsh";

import "../lib/ui/appearance";
import { profile, sessions, sessionsLoaded, timeline } from "../lib/state";
import { fixtureProfile } from "../tests/fixture-profile";
import { ChatWindow } from "../windows/ChatWindow";

profile.set(fixtureProfile);
sessions.set([
  { key: "main", name: "Desktop trial", updatedAt: Date.now(), isMain: true, hasActiveRun: false, unread: 0 },
]);
sessionsLoaded.set(true);
timeline.set([
  { id: "u1", role: "user", ts: Date.now() - 120000, blocks: [{ kind: "text", text: "What should we verify in the desktop trial?" }] },
  {
    id: "a1",
    role: "assistant",
    ts: Date.now() - 60000,
    blocks: [{
      kind: "text",
      text: "Start with the narrow window. Check the connection status, then navigate the chat list using only the keyboard.",
    }],
  },
]);

mount(ChatWindow);
