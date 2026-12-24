import type { Locator } from "@playwright/test";
import { expect, test } from "./fixtures";
import { gotoEditorReady, pressShortcut } from "./helpers";

// The layout picker in the inspector's Style section (issue #273).

test("picking a layout rearranges the page, and one undo puts it back", async ({
  page
}) => {
  await gotoEditorReady(page);

  const layouts = page.getByRole("group", { name: "Layout" });
  const classic = layouts.getByRole("button", { name: "Classic" });
  const band = layouts.getByRole("button", { name: "Band" });
  const amountBlock = page.locator("[data-paper] [data-field-area='pricing']");

  await expect(classic).toHaveAttribute("aria-pressed", "true");
  await expect(amountBlock).toHaveCount(1);

  await band.click();

  // The band leads with what is owed, above the totals that also say it.
  await expect(band).toHaveAttribute("aria-pressed", "true");
  await expect(amountBlock).toHaveCount(2);
  await expect(page.getByLabel("Invoice title")).toHaveValue("Test invoice");

  await pressShortcut(page, "Mod+z");

  await expect(classic).toHaveAttribute("aria-pressed", "true");
  await expect(amountBlock).toHaveCount(1);
});

test("a look that's changed reads as Custom and keeps its layout marked", async ({
  page
}) => {
  await gotoEditorReady(page);

  const layouts = page.getByRole("group", { name: "Layout" });

  await layouts.getByRole("button", { name: "Card" }).click();
  await expect(page.getByText("Custom", { exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Large", exact: true }).click();

  await expect(page.getByText("Custom", { exact: true })).toBeVisible();
  await expect(layouts.getByRole("button", { name: "Card" })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
});

// A control that hangs off a row belongs to the box the row is in.
test("editing controls stay inside the box their row is in", async ({
  page
}) => {
  await gotoEditorReady(page);

  const layouts = page.getByRole("group", { name: "Layout" });
  const isInside = async (control: Locator, box: Locator) => {
    const inner = await control.boundingBox();
    const outer = await box.boundingBox();

    if (!inner || !outer) return false;

    return (
      inner.x >= outer.x &&
      inner.y >= outer.y &&
      inner.x + inner.width <= outer.x + outer.width &&
      inner.y + inner.height <= outer.y + outer.height
    );
  };

  await layouts.getByRole("button", { name: "Band" }).click();

  const totals = page
    .locator("[data-paper] [data-field-area='pricing']")
    .last()
    .locator("xpath=..");

  expect(
    await isInside(
      page.getByRole("button", { name: "Toggle tax per line" }),
      totals
    )
  ).toBe(true);
  expect(
    await isInside(
      page.getByRole("button", { name: "Hide logo" }),
      page.locator("[data-paper] [data-field-area='logo']")
    )
  ).toBe(true);

  await layouts.getByRole("button", { name: "Strip" }).click();

  const details = page.locator("[data-paper] [data-field-area='details']");

  for (const hide of await details
    .getByRole("button", { name: /^Hide / })
    .all()) {
    expect(await isInside(hide, details)).toBe(true);
  }
});
