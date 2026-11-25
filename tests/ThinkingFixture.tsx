import { mount } from "nsh";
import { timeline } from "../lib/state";
import { ChatWindow } from "../windows/ChatWindow";

timeline.set([
  { id: "summary-only", role: "assistant", ts: Date.now(), blocks: [{ kind: "thinking", text: "Earlier summary" }] },
  { id: "reply", role: "assistant", ts: Date.now(), blocks: [
    { kind: "thinking", text: "Reply summary" }, { kind: "text", text: "Visible answer" },
  ] },
]);
mount(ChatWindow);
