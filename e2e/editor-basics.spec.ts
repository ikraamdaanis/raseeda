import { expect, test } from "./fixtures";
import {
  addLineItem,
  createAndOpenInvoice,
  documentsPanel,
  gotoEditorReady,
  isoToday,
  setNumber
} from "./helpers";

// Group B: editor basics. The editor is a live WYSIWYG surface, so "reflects in
// the preview" means the edited value is held by the on-canvas field.

test("blank invoice is dated today and due 30 days out", async ({ page }) => {
  await page.goto("/create");

  // Dates are stamped client-side on first mount, so assert with retry rather
  // than requiring an edit first.
  // The page shows dates in the invoice's format and keeps the stored
  // yyyy-MM-dd value on the picker as data-date.
  await expect(page.getByRole("button", { name: /^Date, / })).toHaveAttribute(
    "data-date",
    isoToday()
  );
  await expect(
    page.getByRole("button", { name: /^Due date, / })
  ).toHaveAttribute("data-date", isoToday(30));
});

test("a blank invoice's first line starts empty, so typing fills it", async ({
  page
}) => {
  await page.goto("/create");

  const description = page.getByLabel("Item, item 1");

  await expect(description).toHaveValue("");
  await expect(description).toHaveAttribute(
    "placeholder",
    "Enter a description"
  );
  await description.click();
  await page.keyboard.type("Logo design");
  await expect(description).toHaveValue("Logo design");
});

test("editing identity fields holds their values", async ({ page }) => {
  await gotoEditorReady(page, "Website redesign");

  await page.getByLabel("From details").fill("Acme Studio\nhello@acme.test");
  await page.getByLabel("To details").fill("Globex Corp\nbilling@globex.test");
  await page.getByLabel("Invoice No.", { exact: true }).fill("INV-2026-014");

  await expect(page.getByLabel("Invoice title")).toHaveValue(
    "Website redesign"
  );
  await expect(page.getByLabel("From details")).toHaveValue(
    "Acme Studio\nhello@acme.test"
  );
  await expect(page.getByLabel("To details")).toHaveValue(
    "Globex Corp\nbilling@globex.test"
  );
  await expect(page.getByLabel("Invoice No.", { exact: true })).toHaveValue(
    "INV-2026-014"
  );
});

test("changing currency updates the symbol across totals and line items", async ({
  page
}) => {
  await gotoEditorReady(page);

  await setNumber(page.getByLabel("Quantity, item 1"), "1");
  await setNumber(page.getByLabel("Unit Price, item 1"), "100");
  await expect(page.getByTestId("subtotal-value")).toHaveText("$100.00");

  await page.getByRole("button", { name: "Change currency" }).click();
  await page
    .getByRole("combobox", { name: "Currency", exact: true })
    .selectOption("€");

  await expect(page.getByTestId("subtotal-value")).toHaveText("€100.00");
  await expect(page.getByLabel("Amount, item 1")).toHaveText("€100.00");
});

test("a dollar that isn't the US one is a custom currency, not Dollar (USD) (issue #282)", async ({
  page
}) => {
  await gotoEditorReady(page);
  await createAndOpenInvoice(page, { currency: "$", currencyCode: "AUD" });
  await expect(page.getByTestId("total-value")).toHaveText("$0.00 AUD");

  await page.getByRole("button", { name: "Quick actions" }).click();

  const palette = page.getByRole("dialog", { name: "Quick actions" });

  await palette.getByRole("combobox").fill("Currency:");
  await expect(
    palette.getByRole("option", { name: "Currency: $ Dollar (USD)" })
  ).toHaveAttribute("data-checked", "false");
  await page.keyboard.press("Escape");
  await expect(palette).toBeHidden();

  await page.getByRole("button", { name: "Change currency" }).click();

  const picker = page.getByRole("combobox", { name: "Currency", exact: true });

  await expect(picker.locator("option:checked")).toHaveText("Custom ($ AUD)");

  await picker.selectOption({ label: "$ Dollar · USD" });
  await expect(page.getByTestId("total-value")).toHaveText("$0.00 USD");
  await expect(picker.locator("option:checked")).toHaveText("$ Dollar · USD");
});

test("section and column labels are editable", async ({ page }) => {
  await gotoEditorReady(page);

  await page.getByLabel("Seller section label").fill("Billed by");
  await page.getByLabel("Client section label").fill("Billed to");
  await page.getByLabel("Description column label").fill("Service");

  await expect(page.getByLabel("Seller section label")).toHaveValue(
    "Billed by"
  );
  await expect(page.getByLabel("Client section label")).toHaveValue(
    "Billed to"
  );
  await expect(page.getByLabel("Description column label")).toHaveValue(
    "Service"
  );

  // The renamed column label flows into the per-cell accessible name.
  await addLineItem(page);
  await expect(page.getByLabel("Service, item 1")).toBeVisible();
});

// A first visit opens at full size on any screen wider than a phone, as a
// document editor does, so the zoom never changes by itself.
for (const viewport of [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 }
]) {
  test(`a ${viewport.width}px screen's first visit opens the page at full size`, async ({
    page
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/create");

    await expect(page.getByRole("button", { name: "Zoom 100%" })).toBeVisible();
  });
}

test.describe("a first visit's side panels", () => {
  test.use({ opensBothPanels: false });

  // The page at full size and both panels don't fit a laptop's screen.
  for (const width of [1280, 1366]) {
    test(`a ${width}px screen shows the whole page beside the inspector`, async ({
      page
    }) => {
      await page.setViewportSize({ width, height: 768 });
      await gotoEditorReady(page);

      const inspector = page.getByRole("complementary", { name: "Inspector" });

      await expect(inspector).toBeVisible();
      await expect(documentsPanel(page)).toBeHidden();

      const paper = await page.locator("[data-paper]").boundingBox();
      const panel = await inspector.boundingBox();

      expect((paper?.x ?? 0) + (paper?.width ?? 0)).toBeLessThanOrEqual(
        panel?.x ?? 0
      );
    });
  }

  test("a wide screen opens both", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoEditorReady(page);

    await expect(documentsPanel(page)).toBeVisible();
    await expect(
      page.getByRole("complementary", { name: "Inspector" })
    ).toBeVisible();
  });

  test("a laptop keeps the documents panel open once it's opened", async ({
    page
  }) => {
    await gotoEditorReady(page);
    await page.getByRole("button", { name: "Show documents panel" }).click();
    await expect(documentsPanel(page)).toBeVisible();

    await page.reload();

    await expect(documentsPanel(page)).toBeVisible();
  });
});

// A popover is a dialog to a screen reader, which reads its name as it opens
// (issue #315).
test("every popover is announced by name", async ({ page }) => {
  await gotoEditorReady(page);

  await page.getByRole("button", { name: "Download", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Download" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: /change currency$/ }).click();
  await expect(page.getByRole("dialog", { name: "Currency" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: /^Due date, / }).click();
  await expect(page.getByRole("dialog", { name: "Due date" })).toBeVisible();
  await page.keyboard.press("Escape");

  await documentsPanel(page)
    .getByRole("button", { name: /^View options/ })
    .click();
  await expect(
    page.getByRole("dialog", { name: "View options" })
  ).toBeVisible();
});

// A label of only spaces prints nothing, so it names nothing either, and the
// paid date's calendar is named as its field is (issue #315).
test("a date's calendar has a name whatever its label holds", async ({
  page
}) => {
  await gotoEditorReady(page);
  await page.evaluate(async () => {
    await Reflect.get(window, "raseeda").createInvoice({
      labels: { paymentDue: "   " },
      sections: { amountPaid: true }
    });
  });

  await page.getByRole("button", { name: /^Due date, / }).click();
  await expect(page.getByRole("dialog", { name: "Due date" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: /^Date paid, / }).click();
  await expect(page.getByRole("dialog", { name: "Date paid" })).toBeVisible();
});

test("a banner over a fitted page leaves its zoom alone", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await gotoEditorReady(page);
  await page.getByRole("button", { name: "Zoom 100%" }).click();
  await page.getByRole("menuitem", { name: /Zoom to fit/ }).click();

  const zoomButton = page.getByRole("button", {
    name: /^Zoom \d+%, fitted to screen$/
  });

  await expect(zoomButton).toBeVisible();

  const fitted = await zoomButton.getAttribute("aria-label");

  await page.getByLabel("To details").fill("Общество");
  await expect(
    page.getByRole("status").filter({ hasText: "can’t print" })
  ).toBeVisible();
  await expect(zoomButton).toHaveAttribute("aria-label", fitted ?? "");
});
