import { mount } from "nsh";
import { profile, timeline } from "../lib/state";
import { ChatWindow } from "../windows/ChatWindow";
import { fixtureProfile } from "./fixture-profile";

profile.set(fixtureProfile);
timeline.set([
  { id: "summary-only", role: "assistant", ts: Date.now(), blocks: [{ kind: "thinking", text: "Earlier summary" }] },
  { id: "reply", role: "assistant", ts: Date.now(), blocks: [
    { kind: "thinking", text: "Reply summary" }, { kind: "text", text: "Visible answer" },
  ] },
]);
mount(ChatWindow);
