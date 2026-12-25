import { expect, test } from "./fixtures";
import {
  addLineItem,
  createAndOpenInvoice,
  gotoEditorReady,
  setNumber
} from "./helpers";

// Group D: pricing and totals. The totals math is unit-tested in Vitest; these
// specs verify the editor wires the inputs to the rendered summary rows.

test("subtotal equals the sum of line amounts", async ({ page }) => {
  await gotoEditorReady(page);

  await setNumber(page.getByLabel("Quantity, item 1"), "2");
  await setNumber(page.getByLabel("Unit Price, item 1"), "50");

  await addLineItem(page);
  await setNumber(page.getByLabel("Quantity, item 2"), "1");
  await setNumber(page.getByLabel("Unit Price, item 2"), "30");

  await expect(page.getByTestId("subtotal-value")).toHaveText("$130.00");
});

test("tax percentage applies to the subtotal", async ({ page }) => {
  await gotoEditorReady(page);

  await setNumber(page.getByLabel("Quantity, item 1"), "1");
  await setNumber(page.getByLabel("Unit Price, item 1"), "100");
  await expect(page.getByTestId("subtotal-value")).toHaveText("$100.00");

  await setNumber(page.getByLabel("Tax percentage"), "10");
  await expect(page.getByTestId("tax-amount")).toHaveText("$10.00");
  await expect(page.getByTestId("total-value")).toHaveText("$110.00 USD");
});

test("a click on a rate's % sign lands in the rate", async ({ page }) => {
  await gotoEditorReady(page);

  const rate = page.getByLabel("Tax percentage");
  const sign = rate.locator("xpath=following-sibling::label");

  await expect(sign).toHaveText("%");
  await sign.click();
  await expect(rate).toBeFocused();
});

// Its wrapper is one element in both modes, so the box isn't built afresh.
test("a rate's box is the same one after a look at Preview", async ({
  page
}) => {
  await gotoEditorReady(page);

  const rate = page.getByLabel("Tax percentage");
  const mode = page.getByRole("group", { name: "Mode" });

  // A rate, so the row prints and Preview keeps it.
  await setNumber(rate, "20");
  await rate.evaluate(input => input.setAttribute("data-kept", ""));
  await mode.getByRole("button", { name: "Preview" }).click();
  await expect(rate).toHaveAttribute("readonly");
  await mode.getByRole("button", { name: "Edit" }).click();

  await expect(rate).toHaveAttribute("data-kept", "");
});

test("tax prints once a rate is typed, 0% included", async ({ page }) => {
  await gotoEditorReady(page);
  await setNumber(page.getByLabel("Unit Price, item 1"), "450");

  const mode = page.getByRole("group", { name: "Mode" });
  const edit = mode.getByRole("button", { name: "Edit" });
  const preview = mode.getByRole("button", { name: "Preview" });
  const rate = page.getByLabel("Tax percentage");

  await expect(rate).toHaveValue("");
  await preview.click();
  await expect(page.getByTestId("total-value")).toHaveText("$450.00 USD");
  await expect(page.getByTestId("tax-amount")).toHaveCount(0);

  await edit.click();
  await setNumber(rate, "0");
  await preview.click();
  await expect(rate).toHaveValue("0");
  await expect(page.getByTestId("tax-amount")).toHaveText("$0.00");

  await edit.click();
  await rate.click();
  await rate.press("ControlOrMeta+a");
  await rate.press("Backspace");
  await rate.blur();
  await preview.click();
  await expect(page.getByTestId("tax-amount")).toHaveCount(0);
});

test("fees add and discounts subtract from the total", async ({ page }) => {
  await gotoEditorReady(page);

  await setNumber(page.getByLabel("Quantity, item 1"), "1");
  await setNumber(page.getByLabel("Unit Price, item 1"), "100");

  await setNumber(page.getByLabel("Fees amount"), "20");
  await expect(page.getByTestId("total-value")).toHaveText("$120.00 USD");

  await setNumber(page.getByLabel("Discounts amount"), "30");
  await expect(page.getByTestId("total-value")).toHaveText("$90.00 USD");
});

test("total never drops below zero", async ({ page }) => {
  await gotoEditorReady(page);

  await setNumber(page.getByLabel("Quantity, item 1"), "1");
  await setNumber(page.getByLabel("Unit Price, item 1"), "100");

  await setNumber(page.getByLabel("Discounts amount"), "500");
  await expect(page.getByTestId("total-value")).toHaveText("$0.00 USD");
});

test("money values render to two decimal places", async ({ page }) => {
  await gotoEditorReady(page);

  await setNumber(page.getByLabel("Quantity, item 1"), "3");
  await setNumber(page.getByLabel("Unit Price, item 1"), "10");

  await expect(page.getByTestId("subtotal-value")).toHaveText("$30.00");
  await expect(page.getByTestId("total-value")).toHaveText("$30.00 USD");
});

test("decimals typed on a zero-decimal currency are dropped, not added on (issue #278)", async ({
  page
}) => {
  await gotoEditorReady(page);
  await createAndOpenInvoice(page, {
    currency: "¥",
    currencyCode: "JPY",
    items: [{ description: "Work", quantity: 1, unitPrice: 0 }]
  });

  await setNumber(page.getByLabel("Unit Price, item 1"), "1500.00");
  await expect(page.getByLabel("Unit Price, item 1")).toHaveValue("¥1,500");
  await expect(page.getByTestId("total-value")).toHaveText("¥1,500 JPY");

  await setNumber(page.getByLabel("Fees amount"), "250.00");
  await expect(page.getByTestId("total-value")).toHaveText("¥1,750 JPY");
});

test("a weak currency's rate keeps its digits and converts by them (issue #281)", async ({
  page
}) => {
  await gotoEditorReady(page);
  await createAndOpenInvoice(page, {
    currency: "₫",
    currencyCode: "VND",
    items: [{ description: "Work", quantity: 1, unitPrice: 50_000_000 }],
    sections: { currencyConversion: true },
    currencyConversion: { currency: "$", currencyCode: "USD", showRate: true }
  });

  const rate = page.getByLabel("Exchange rate, USD per VND");

  await setNumber(rate, "0.0000393");
  await expect(rate).toHaveValue("0.0000393");
  await expect(page.getByTestId("total-value")).toContainText("$1,965.00");

  await setNumber(rate, "0.0000004");
  await expect(rate).toHaveValue("0.0000004");
  await rate.focus();
  await expect(rate).toHaveValue("0.0000004");
  await expect(page.getByTestId("total-value")).toContainText("$20.00");
});

test("a figure too long to hold exactly stops at the most a field takes (issue #284)", async ({
  page
}) => {
  await gotoEditorReady(page);

  const price = page.getByLabel("Unit Price, item 1");

  await setNumber(page.getByLabel("Quantity, item 1"), "1");
  await setNumber(price, "9999999999999999999999");
  await expect(price).toHaveValue("$999,999,999,999.00");
  await expect(page.getByTestId("total-value")).toHaveText(
    "$999,999,999,999.00 USD"
  );

  await setNumber(price, "-9999999999999999999999");
  await expect(price).toHaveValue("-$999,999,999,999.00");

  await setNumber(page.getByLabel("Quantity, item 1"), "9999999999999999");
  await expect(page.getByLabel("Quantity, item 1")).toHaveValue("999999999999");
});
