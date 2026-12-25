import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import {
  createAndOpenInvoice,
  gotoEditorReady,
  isoToday,
  setNumber
} from "./helpers";

// Every value and every optional part is changed on the page; the inspector
// only holds how the invoice looks and reads.

function modeButton(page: Page, name: "Edit" | "Preview") {
  return page
    .getByRole("group", { name: "Mode" })
    .getByRole("button", { name });
}

test("the inspector holds looks and formats, not values or sections", async ({
  page
}) => {
  await gotoEditorReady(page);

  const inspector = page.getByRole("complementary", { name: "Inspector" });

  await expect(
    inspector.getByRole("button", { name: "Format", exact: true })
  ).toBeVisible();
  await expect(
    inspector.getByRole("button", { name: "Sections", exact: true })
  ).toHaveCount(0);
  await expect(inspector.getByLabel("Currency", { exact: true })).toHaveCount(
    0
  );
  await expect(inspector.getByLabel("Issue date")).toHaveCount(0);
  await expect(inspector.getByLabel("Payment terms")).toHaveCount(0);
});

test("a part that's off is added from its slot and hidden with its ×", async ({
  page
}) => {
  await gotoEditorReady(page);

  const footerSlot = page.getByRole("button", { name: "Add to the footer" });

  await footerSlot.click();

  const menu = page.getByRole("menu");

  await expect(menu.getByRole("menuitem")).toHaveText([
    "Notes",
    "Terms",
    "Late payment fee",
    "Signature"
  ]);

  await menu.getByRole("menuitem", { name: "Terms" }).click();

  await expect(page.getByLabel("Terms and conditions content")).toBeVisible();

  await footerSlot.click();

  await expect(page.getByRole("menu").getByRole("menuitem")).toHaveText([
    "Notes",
    "Late payment fee",
    "Signature"
  ]);

  await expect(page.getByRole("menu")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await page.getByRole("button", { name: "Hide terms" }).click();

  await expect(page.getByLabel("Terms and conditions content")).toHaveCount(0);

  await page.getByRole("button", { name: "Hide PO number" }).click();

  await expect(page.getByLabel("PO number", { exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Add to the details" }).click();
  await page.getByRole("menuitem", { name: "PO number" }).click();

  await expect(page.getByLabel("PO number", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Add shipping" }).click();

  await expect(page.getByLabel("Shipping section label")).toBeVisible();

  await page.getByRole("button", { name: "Hide discounts" }).click();

  await expect(page.getByLabel("Discounts label")).toHaveCount(0);

  await modeButton(page, "Preview").click();

  await expect(page.getByRole("button", { name: /^Add / })).toHaveCount(0);

  await modeButton(page, "Edit").click();
  await page.getByRole("button", { name: "Add discounts" }).click();

  await expect(page.getByLabel("Discounts label")).toBeVisible();
});

// The agent guide's click path names the controls an agent finds its way by
// (issue #313): a slot is named for its one part, or for its area once more
// than one of the area's parts is off.
test("the agent guide names every slot a part is added from", async ({
  page
}) => {
  await gotoEditorReady(page);

  const paper = page.locator("[data-paper]");

  for (const name of [
    "Hide tax",
    "Hide discounts",
    "Hide PO number",
    "Hide service period",
    "Hide logo"
  ]) {
    await paper.getByRole("button", { name }).click({ force: true });
  }

  const guide = await (await page.request.get("/llms-full.txt")).text();

  for (const slot of [
    "Add logo",
    "Add shipping",
    "Add to the details",
    "Add to the totals",
    "Add to the footer"
  ]) {
    await expect(paper.getByRole("button", { name: slot })).toBeVisible();
    expect(guide, `the guide names "${slot}"`).toContain(`"${slot}"`);
  }
});

// A one-part slot is named in a sentence, its part's initials left as they are.
test("the PO number's slot keeps the capitals of PO", async ({ page }) => {
  await gotoEditorReady(page);

  // The only detail that's off, so its slot names it.
  await page.evaluate(async () => {
    await Reflect.get(window, "raseeda").createInvoice({
      sections: { poNumber: false, supplyDate: true, servicePeriod: true }
    });
  });

  const paper = page.locator("[data-paper]");

  await expect(
    paper.getByRole("button", { name: "Add PO number", exact: true })
  ).toBeVisible();
  await expect(
    paper.getByRole("button", { name: "Add shipping", exact: true })
  ).toBeVisible();
});

test("the logo hides with its × and comes back from its slot", async ({
  page
}) => {
  await gotoEditorReady(page);

  await page.getByRole("button", { name: "Hide logo" }).click();

  await expect(
    page.getByRole("button", { name: "Upload logo", exact: true })
  ).toHaveCount(0);

  await page.getByRole("button", { name: "Add logo" }).click();

  await expect(
    page.getByRole("button", { name: "Upload logo", exact: true })
  ).toBeVisible();
});

test("the paid stamp is switched on beside the amount paid", async ({
  page
}) => {
  await gotoEditorReady(page);

  await setNumber(page.getByLabel("Quantity, item 1"), "1");
  await setNumber(page.getByLabel("Unit Price, item 1"), "100");
  await setNumber(page.getByLabel("Amount paid", { exact: true }), "100");

  const stamp = page.getByRole("button", { name: "Toggle paid stamp" });

  await expect(stamp).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("PAID", { exact: true })).toHaveCount(1);

  await stamp.click();

  await expect(stamp).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.locator('[data-field-area="title"]').getByText("PAID")
  ).toBeVisible();
});

test("payment terms set the due date from its calendar and follow the issue date", async ({
  page
}) => {
  await gotoEditorReady(page);

  const dueDate = page.getByRole("button", { name: /^Due date, / });

  await dueDate.click();

  const terms = page.getByRole("group", { name: "Payment terms" });

  await expect(terms.getByRole("button", { name: "Net 30" })).toHaveAttribute(
    "aria-pressed",
    "true"
  );

  await terms.getByRole("button", { name: "Net 14" }).click();

  await expect(dueDate).toHaveAttribute("data-date", isoToday(14));

  // A day in the month the calendar opens on, so it's always in view.
  const nextDay = await page.evaluate(() => {
    const date = new Date();
    const offset = date.getDate() === 1 ? 1 : -1;

    date.setDate(date.getDate() + offset);

    return { offset, day: date.toLocaleDateString() };
  });

  await page.getByRole("button", { name: /^Date, / }).click();
  await page.locator(`[data-day="${nextDay.day}"]`).click();

  await expect(page.getByRole("button", { name: /^Date, / })).toHaveAttribute(
    "data-date",
    isoToday(nextDay.offset)
  );
  await expect(dueDate).toHaveAttribute(
    "data-date",
    isoToday(nextDay.offset + 14)
  );
});

test("the total opens the currency and the second currency", async ({
  page
}) => {
  await gotoEditorReady(page);

  await setNumber(page.getByLabel("Quantity, item 1"), "1");
  await setNumber(page.getByLabel("Unit Price, item 1"), "100");

  await page.getByRole("button", { name: "Change currency" }).click();
  await page
    .getByRole("combobox", { name: "Currency", exact: true })
    .selectOption("£");

  await expect(page.getByTestId("total-value")).toHaveText("£100.00 GBP");

  await page.getByRole("button", { name: "Add second currency" }).click();

  await expect(
    page.getByRole("combobox", { name: "Also show in" })
  ).toBeFocused();

  await page.keyboard.press("Escape");

  const rate = page.getByLabel(/^Exchange rate, /);

  await expect(rate).toBeVisible();

  await page.getByRole("button", { name: "Hide exchange rate" }).click();

  await expect(rate).toHaveCount(0);

  await page.getByRole("button", { name: "Add exchange rate" }).click();

  await expect(rate).toBeVisible();

  await modeButton(page, "Preview").click();

  await expect(
    page.getByRole("button", { name: "Change currency" })
  ).toHaveCount(0);
  await expect(page.getByTestId("total-value")).toHaveText("£100.00 GBP");
});

test("the rate is set from the total with its line left off the page", async ({
  page
}) => {
  await gotoEditorReady(page);

  await setNumber(page.getByLabel("Quantity, item 1"), "1");
  await setNumber(page.getByLabel("Unit Price, item 1"), "100");
  await page.getByRole("button", { name: "Change currency" }).click();
  await page
    .getByRole("combobox", { name: "Currency", exact: true })
    .selectOption("£");
  await page.getByRole("button", { name: "Add second currency" }).click();
  await page.getByRole("combobox", { name: "Also show in" }).selectOption("$");

  const popover = page.getByRole("dialog", { name: "Currency" });
  const rate = popover.getByRole("textbox", { name: "Rate, USD per 1 GBP" });
  const line = page.locator("[data-paper]").getByText(/^Exchange rate: /);

  await setNumber(rate, "1.25");
  await expect(line).toBeVisible();

  await popover
    .getByRole("switch", { name: "Show the rate under the totals" })
    .click();
  await expect(line).toHaveCount(0);

  await setNumber(rate, "1.5");
  await expect(page.getByTestId("total-value")).toHaveText("£100.00 / $150.00");

  await page.keyboard.press("Escape");
  await modeButton(page, "Preview").click();

  await expect(page.getByTestId("total-value")).toHaveText("£100.00 / $150.00");
  await expect(line).toHaveCount(0);
});

test("a rate with no source or date can have its line hidden from the note", async ({
  page
}) => {
  await gotoEditorReady(page);
  await createAndOpenInvoice(page, {
    currency: "£",
    currencyCode: "GBP",
    items: [{ description: "Work", quantity: 1, unitPrice: 100 }],
    sections: { currencyConversion: true },
    currencyConversion: { currency: "$", currencyCode: "USD", rate: 1.25 }
  });

  await page.getByRole("button", { name: "Hide this line" }).click();

  await expect(page.getByLabel(/^Exchange rate, /)).toHaveCount(0);
  await expect(page.getByTestId("total-value")).toHaveText("£100.00 / $125.00");
});
