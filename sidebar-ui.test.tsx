import { expect, open, test } from "nsh/test";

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
  expect(text()).toContain("RUNNING");
  expect(text()).toContain("Beta build");
  expect(text()).not.toContain("Alpha needs you");
  expect(text()).not.toContain("Gamma notes");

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
