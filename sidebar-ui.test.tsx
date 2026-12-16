import { expect, open, test } from "nsh/test";

test("the titlebar sidebar toggle works by keyboard and pointer at the minimum width", async () => {
  const app = await open("./tests/SidebarFixture.tsx", { platform: "windows", width: 760, height: 520 });
  const collapse = "label:Collapse sidebar";
  const expand = "label:Expand sidebar";
  const search = "label:Search sessions";

  expect(app.texts()).toContain("OpenClaw Shell");
  expect(app.texts()).not.toContain("Chats");
  expect(app.shows(search)).toBe(true);

  await app.keyboard.press("tab");
  await app.keyboard.press("enter");
  expect(app.shows(collapse)).toBe(false);
  expect(app.shows(search)).toBe(false);

  const rest = app.viewStyle(expand)?.backgroundColor;
  await app.hover(expand);
  expect(app.viewStyle(expand)?.backgroundColor).not.toBe(rest);
  await app.hover("text:OpenClaw Shell");
  expect(app.viewStyle(expand)?.backgroundColor).toBe(rest);

  await app.press(expand);
  expect(app.shows(expand)).toBe(false);
  expect(app.shows(collapse)).toBe(true);
  expect(app.shows(search)).toBe(true);
});

test("sessions group by attention and search narrows the list", async () => {
  const app = await open("./tests/SidebarFixture.tsx", { platform: "windows", width: 1040, height: 720 });
  const text = () => app.texts().join("\n");

  expect(text()).toContain("NEEDS ATTENTION");
  expect(text()).toContain("RUNNING");
  expect(text()).toContain("RECENT");
  expect(text()).toContain("Alpha needs you");
  expect(text()).toContain("Beta build");
  expect(text()).toContain("Gamma notes");

  await app.type("label:Search sessions", "Beta");
  expect(text()).toContain("RESULTS");
  expect(text()).toContain("Beta build");
  expect(app.shows("label:Open Alpha needs you, Unread")).toBe(false);
  expect(app.shows("label:Open Gamma notes")).toBe(false);

  await app.type("label:Search sessions", "missing");
  expect(text()).toContain("No matching chats");

  await app.press("label:Clear search");
  expect(text()).toContain("Alpha needs you");
  expect(text()).toContain("Gamma notes");

  await app.rightClick("text:Alpha needs you");
  expect(text()).toContain("Copy session ID");
  await app.press("text:Copy session ID");
  expect(app.clipboard()).toBe("alpha");
});
