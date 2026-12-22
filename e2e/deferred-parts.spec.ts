import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { gotoEditorReady, pressShortcut } from "./helpers";

// Parts of the editor whose code is fetched after the first screen
// (issue #257) work the same however late it comes. The patterns match the
// module in development and the built file alike.

const CALENDAR_FILE = /\/calendar[.-][^/]*$/;
const PALETTE_FILE = /\/command-palette[.-][^/]*$/;
const PHONE_FORM_FILE = /\/phone-form[.-][^/]*$/;

// Holds a file back until the returned function is called.
async function holdBack(page: Page, file: RegExp) {
  let letGo = () => {};
  const held = new Promise<void>(resolve => {
    letGo = resolve;
  });

  await page.route(file, async route => {
    await held;
    await route.continue();
  });

  return () => letGo();
}

test("a date pressed before the calendar is here opens once it is", async ({
  page
}) => {
  const letGo = await holdBack(page, CALENDAR_FILE);

  await gotoEditorReady(page);
  await page.getByRole("button", { name: /^Date, / }).click();
  await expect(page.getByRole("grid")).toBeHidden();
  letGo();

  await expect(page.getByRole("grid")).toBeVisible();
  await expect(page.locator("[data-slot=popover-content] :focus")).toHaveCount(
    1
  );
});

test("quick actions asked for early open once they're here", async ({
  page
}) => {
  const letGo = await holdBack(page, PALETTE_FILE);

  await gotoEditorReady(page);
  await pressShortcut(page, "Mod+k");
  letGo();

  await expect(page.getByPlaceholder("Type a command or search")).toBeFocused();
});

test("a part that fails to load says so, and the editor stays", async ({
  page
}) => {
  await page.route(CALENDAR_FILE, route => route.abort());
  await gotoEditorReady(page, "Kept title");
  await page.getByRole("button", { name: /^Date, / }).click();

  await expect(page.getByText(/^Couldn’t load that\./)).toBeVisible();
  await expect(page.getByLabel("Invoice title")).toHaveValue("Kept title");

  await page.unroute(CALENDAR_FILE);
  await page.getByRole("button", { name: /^Date, / }).click();
  await expect(page.getByRole("grid")).toBeVisible();
});

test("a phone waits for its form rather than show without it", async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 });

  const letGo = await holdBack(page, PHONE_FORM_FILE);

  await page.goto("/create");
  await expect(page.getByLabel("Loading editor")).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(0);
  letGo();

  await expect(page.getByRole("form", { name: "Invoice" })).toBeVisible();
});
