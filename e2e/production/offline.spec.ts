import { expect, test } from "@playwright/test";

// Once the editor has loaded, the service worker holds everything a PDF needs,
// so one can be made with no network (issue #228).

test.use({ serviceWorkers: "allow" });

test.beforeEach(async ({ context }) => {
  // Keeps the tests out of the usage counts.
  await context.route("**/api/event", route => route.abort());
});

test("a PDF downloads offline once the editor has loaded", async ({
  page,
  context
}) => {
  await page.goto("/create");
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);

  await page.getByLabel("Invoice title").fill("Offline invoice");

  const downloadPromise = page.waitForEvent("download");

  await page.getByRole("button", { name: "Download", exact: true }).click();
  await page.getByRole("button", { name: "Download PDF" }).click();

  expect((await downloadPromise).suggestedFilename()).toMatch(/\.pdf$/);
});

// Built files are matched by address alone: a host that sends `Vary` (vite
// preview's `Vary: Origin`) would otherwise hide the cached scripts and fonts
// from the page's own requests, which carry an Origin header the worker's
// didn't (issue #312).
test("the editor reloads offline once it has loaded", async ({
  page,
  context
}) => {
  await page.goto("/create");
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await expect(page.getByLabel("Invoice title")).toBeVisible();
  await context.setOffline(true);

  await page.reload();

  await expect(page.getByLabel("Invoice title")).toBeVisible();
  await page.getByLabel("Invoice title").fill("Offline invoice");
  await expect(page.getByLabel("Invoice title")).toHaveValue("Offline invoice");
});
