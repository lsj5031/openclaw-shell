import { expect, open, test } from "nsh/test";

test("the transcript separates days and keeps tool-only turns out of the thread", async () => {
  const app = await open("./tests/TimelineFixture.tsx", { platform: "windows", width: 1040, height: 720 });
  const text = () => app.texts().join("\n");

  expect(text()).toContain("Yesterday");
  expect(text()).toContain("Today");
  expect(text()).toContain("healthy");
  expect(text()).not.toContain("**");
  expect(text()).toContain("gateway-health.md");
  expect(text()).not.toContain("/home/leo/");
  expect(text()).not.toContain("MEDIA:");
  expect(text()).not.toContain("device.status");
  expect(text()).not.toContain("device.info");
  expect(text()).not.toContain("freeBytes");
});

test("an external PDF file card opens its browser link", async () => {
  const app = await open("./tests/TimelineFixture.tsx", { platform: "windows", width: 1040, height: 1100 });
  await app.press("label:Open artifact Reference.pdf");
  expect(app.openedUrls()).toEqual(["https://example.invalid/reference.pdf"]);
});

test("Open and Download on a gateway PDF card pass the fetched PDF to the selected native worker", async () => {
  const actions: string[] = [];
  const url = "https://192.168.1.164:49199/api/artifacts/download/fixture-ticket";
  const app = await open("./tests/TimelineFixture.tsx", {
    platform: "windows", width: 1040, height: 1100,
    network: { [url]: { body: "%PDF-1.4\n%%EOF", headers: { "content-type": "application/pdf" } } },
    modules: { "openclaw-shell/native": {
      "Profile.openArtifactPdf": (name, data) => { actions.push(`open ${name} ${data}`); return null; },
      "Profile.saveArtifactPdf": (name, data) => { actions.push(`save ${name} ${data}`); return "fixture.pdf"; },
    } },
  });
  expect(actions).toEqual([]);
  expect(app.texts()).toContain("Kitchenware-Hard-A4.pdf");
  expect(app.texts().join("\n")).not.toContain("fixture-ticket");
  await app.press("label:Open artifact Kitchenware-Hard-A4.pdf");
  await app.press("label:Download Kitchenware-Hard-A4.pdf");
  expect(actions).toEqual(["open Kitchenware-Hard-A4.pdf JVBERi0xLjQKJSVFT0Y=", "save Kitchenware-Hard-A4.pdf JVBERi0xLjQKJSVFT0Y="]);
  expect(app.openedUrls()).toEqual([]);
});

test("historical PDF bytes launch only on Open and show the saved path when a viewer is unavailable", async () => {
  const actions: string[] = [];
  const data = "JVBERi0xLjQKJSVFT0Y=";
  const saved = "C:\\fixture\\artifact-Archived.pdf";
  const app = await open("./tests/TimelineFixture.tsx", {
    platform: "windows", width: 1040, height: 1100,
    modules: { "openclaw-shell/native": {
      "Profile.openArtifactPdf": (name, bytes) => { actions.push(`open ${name} ${bytes}`); return saved; },
      "Profile.saveArtifactPdf": (name, bytes) => { actions.push(`save ${name} ${bytes}`); return saved; },
    } },
  });
  expect(actions).toEqual([]);
  await app.press("label:Download Archived.pdf");
  expect(actions).toEqual([`save Archived.pdf ${data}`]);
  await app.press("label:Open artifact Archived.pdf");
  expect(actions).toEqual([`save Archived.pdf ${data}`, `open Archived.pdf ${data}`]);
  expect(app.texts().join("\n")).toContain(saved);
  expect(app.openedUrls()).toEqual([]);
});
