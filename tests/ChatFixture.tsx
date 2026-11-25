import { mount } from "nsh";
import { profile } from "../lib/state";
import { ChatWindow } from "../windows/ChatWindow";
import { fixtureProfile } from "./fixture-profile";

profile.set(fixtureProfile);
mount(ChatWindow);
