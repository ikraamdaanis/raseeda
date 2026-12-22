import { expect, test } from "./fixtures";
import {
  addLineItem,
  gotoEditorReady,
  pressShortcut,
  setNumber
} from "./helpers";

// Group C: line items. The numeric fields coerce input (strip non-digits and
// signs, tolerate fractions) and the amount recomputes live, so these are the
// most defect-prone cells in the editor.

test("adds and removes line items", async ({ page }) => {
  await gotoEditorReady(page);

  await expect(page.getByLabel("Item, item 1")).toBeVisible();
  await expect(page.getByLabel("Item, item 2")).toHaveCount(0);

  await addLineItem(page);
  await expect(page.getByLabel("Item, item 2")).toBeVisible();

  await addLineItem(page);
  await expect(page.getByLabel("Item, item 3")).toBeVisible();

  await page.getByRole("button", { name: "Remove item 3" }).click();
  await expect(page.getByLabel("Item, item 3")).toHaveCount(0);

  await page.getByRole("button", { name: "Remove item 2" }).click();
  await expect(page.getByLabel("Item, item 2")).toHaveCount(0);

  // The last remaining item cannot be removed, so its remove button is gone.
  await expect(page.getByRole("button", { name: "Remove item 1" })).toHaveCount(
    0
  );
});

test("Add item puts the caret in the new line, and undo takes it away", async ({
  page
}) => {
  await gotoEditorReady(page);
  await addLineItem(page);

  const description = page.getByLabel("Item, item 2");

  await expect(description).toBeFocused();
  await page.keyboard.type("Second row");
  await expect(description).toHaveValue("Second row");

  await pressShortcut(page, "Mod+z");
  await expect(description).toHaveValue("");
  await pressShortcut(page, "Mod+z");
  await expect(description).toHaveCount(0);
  await expect(page.locator('[data-field-area="items"]')).toHaveAttribute(
    "data-history-flash",
    ""
  );
});

test("amount recomputes live as quantity and price change", async ({
  page
}) => {
  await gotoEditorReady(page);

  const quantity = page.getByLabel("Quantity, item 1");
  const unitPrice = page.getByLabel("Unit Price, item 1");
  const amount = page.getByLabel("Amount, item 1");

  await setNumber(quantity, "3");
  await setNumber(unitPrice, "100");
  await expect(amount).toHaveText("$300.00");

  await setNumber(quantity, "4");
  await expect(amount).toHaveText("$400.00");

  await setNumber(unitPrice, "2.5");
  await expect(amount).toHaveText("$10.00");
});

test("accepts fractional quantities", async ({ page }) => {
  await gotoEditorReady(page);

  await setNumber(page.getByLabel("Quantity, item 1"), "2.5");
  await setNumber(page.getByLabel("Unit Price, item 1"), "4");
  await expect(page.getByLabel("Amount, item 1")).toHaveText("$10.00");
});

// A click selects the figure, so typing replaces it: clicking a new line's
// quantity of 1 and typing 2 used to give 21 (issue #254).
test("typing into a clicked number field replaces its figure", async ({
  page
}) => {
  await gotoEditorReady(page);
  await addLineItem(page);

  const quantity = page.getByLabel("Quantity, item 2");
  const unitPrice = page.getByLabel("Unit Price, item 2");

  await expect(quantity).toHaveValue("1");
  await quantity.click();
  await page.keyboard.type("2");
  await expect(quantity).toHaveValue("2");

  await unitPrice.click();
  await page.keyboard.type("50");
  await expect(page.getByLabel("Amount, item 2")).toHaveText("$100.00");
});

test("coerces non-numeric input to zero, never NaN", async ({ page }) => {
  await gotoEditorReady(page);

  const quantity = page.getByLabel("Quantity, item 1");
  const amount = page.getByLabel("Amount, item 1");

  await setNumber(page.getByLabel("Unit Price, item 1"), "50");
  await setNumber(quantity, "3");
  await expect(amount).toHaveText("$150.00");

  await setNumber(quantity, "abc");
  await expect(amount).toHaveText("$0.00");
  await expect(amount).not.toContainText("NaN");
});

test("keeps a leading minus, so a line can be a credit", async ({ page }) => {
  await gotoEditorReady(page);

  const quantity = page.getByLabel("Quantity, item 1");

  await setNumber(quantity, "-5");
  await expect(quantity).toHaveValue("-5");

  await setNumber(page.getByLabel("Unit Price, item 1"), "10");
  await expect(page.getByLabel("Amount, item 1")).toHaveText("-$50.00");

  await setNumber(quantity, "5-");
  await expect(quantity).toHaveValue("5");
});

test("handles many items without losing rows", async ({ page }) => {
  await gotoEditorReady(page);

  for (let index = 0; index < 5; index++) {
    await addLineItem(page);
  }

  await expect(page.getByLabel("Item, item 6")).toBeVisible();

  await page.getByLabel("Item, item 6").fill("Sixth item");
  await expect(page.getByLabel("Item, item 6")).toHaveValue("Sixth item");
});

// The description's width follows the other columns, so a figure in one line
// can wrap another line's text without that line changing.
test("a description grows when another line's price narrows it", async ({
  page
}) => {
  await gotoEditorReady(page);
  await addLineItem(page);

  const description = page.getByLabel("Item, item 1");

  await description.fill("word word word word word word word word word w");

  // Out of the field, so its focus padding is off.
  await page.getByLabel("Item, item 2").focus();
  await expect
    .poll(() => description.evaluate(field => field.getAnimations().length))
    .toBe(0);

  const oneLine = await description.evaluate(field => field.clientHeight);

  await setNumber(page.getByLabel("Unit Price, item 2"), "123456789012");
  await expect
    .poll(() => description.evaluate(field => field.clientHeight))
    .toBeGreaterThan(oneLine);
});
