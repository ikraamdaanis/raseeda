import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { newInvoiceOnPhone, phoneLibrary, showPhoneLibrary } from "./helpers";

// Group: the editor on a phone, which edits in a form and shows the page,
// fitted and read-only, on its Page tab (issue #213).
test.use({
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  isMobile: true
});

function pageScale(page: Page) {
  return page
    .locator("[data-paper]")
    .evaluate(paper =>
      Number(/scale\(([\d.]+)\)/.exec(paper.style.transform)?.[1])
    );
}

function tabBar(page: Page) {
  return page.getByRole("navigation", { name: "Editor" });
}

// The bar steps aside while a field is typed in, so whatever was being typed
// is left first, as tapping Done would.
async function showPage(page: Page) {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  });
  await tabBar(page).getByRole("tab", { name: "Page" }).tap();
  await expect.poll(() => pageScale(page)).toBeLessThan(0.6);
}

test("a phone edits in a form, typed at 16px, with the bar out of the way", async ({
  page
}) => {
  await page.goto("/create");
  const toDetails = page.getByRole("textbox", { name: "To details" });

  await expect(page.getByRole("form", { name: "Invoice" })).toBeVisible();
  await expect(page.locator("[data-paper]")).toHaveCount(0);
  // 16px or more, so iOS doesn't zoom in on a field it focuses.
  expect(
    await toDetails.evaluate(field =>
      parseFloat(getComputedStyle(field).fontSize)
    )
  ).toBeGreaterThanOrEqual(16);

  await toDetails.tap();
  await toDetails.fill("Globex Corp");

  // The bar steps aside for the keyboard while a field is typed in.
  await expect(tabBar(page)).toBeHidden();

  await toDetails.blur();

  await expect(tabBar(page)).toBeVisible();
});

test("the form's controls are 44px tap targets", async ({ page }) => {
  await page.goto("/create");
  await expect(page.getByRole("form", { name: "Invoice" })).toBeVisible();

  const smallTargets = await page.locator("[data-phone-form]").evaluate(form =>
    Array.from(
      form.querySelectorAll<HTMLElement>(
        "button, input:not([type=file]):not([aria-hidden=true]), select, textarea"
      )
    )
      .filter(control => control.offsetParent !== null)
      .filter(control => {
        const rect = control.getBoundingClientRect();
        const after = getComputedStyle(control, "::after");
        const height = Math.max(rect.height, parseFloat(after.height) || 0);
        const width = Math.max(rect.width, parseFloat(after.width) || 0);

        return height < 44 || width < 44;
      })
      .map(control => control.getAttribute("aria-label") ?? control.textContent)
  );

  expect(smallTargets).toEqual([]);
});

test("the Page tab shows the page, and tapping a field opens it in the form", async ({
  page
}) => {
  await page.goto("/create");
  await page.getByRole("textbox", { name: "To details" }).fill("Globex Corp");
  await showPage(page);

  await expect(page.getByRole("form", { name: "Invoice" })).toHaveCount(0);

  // In Preview a field's wrapper takes the tap, which Playwright reads as the
  // field being covered; the tap still lands where a finger would.
  await page
    .locator('[data-paper] [data-field="client.content"]')
    .tap({ force: true });

  const toDetails = page.getByRole("textbox", { name: "To details" });

  // The bar has stepped aside for the keyboard, so it's read while hidden.
  await expect(page.locator("#phone-tab-form")).toHaveAttribute(
    "aria-selected",
    "true"
  );
  await expect(toDetails).toBeFocused();
  await expect(toDetails).toBeInViewport();
});

test("a part says what it is, whatever its printed heading is renamed to", async ({
  page
}) => {
  await page.goto("/create");

  const clientPart = page.getByRole("region", { name: "Your client" });
  const toLabel = clientPart.getByRole("textbox", { name: "To label" });

  await expect(
    clientPart.getByText("Who it’s for: their name or business and address.")
  ).toBeVisible();

  await toLabel.fill("Bill To");
  await toLabel.press("Enter");

  await expect(toLabel).not.toBeFocused();
  await expect(clientPart).toBeVisible();

  await showPage(page);

  // The page's labels are fields, so it's their values that are read.
  await expect
    .poll(() =>
      page
        .locator("[data-paper]")
        .evaluate(paper =>
          Array.from(
            paper.querySelectorAll<HTMLInputElement>("input, textarea"),
            field => field.value
          )
        )
    )
    .toContain("Bill To");
});

test("only a label that prints is a field", async ({ page }) => {
  await page.goto("/create");

  const paymentPart = page.getByRole("region", { name: "Payment details" });
  const ibanLabel = paymentPart.getByRole("textbox", { name: "IBAN label" });

  await expect(ibanLabel).toHaveCount(0);

  await paymentPart.getByRole("button", { name: "More bank fields" }).tap();
  await paymentPart
    .getByRole("textbox", { name: "IBAN", exact: true })
    .fill("DE89 3704 0044 0532 0130 00");

  await expect(ibanLabel).toBeVisible();
});

test("the bank rows are the ones the currency needs, the rest a tap away", async ({
  page
}) => {
  await page.goto("/create");

  const paymentPart = page.getByRole("region", { name: "Payment details" });
  const routingNumber = paymentPart.getByRole("textbox", {
    name: "Routing number",
    exact: true
  });
  const iban = paymentPart.getByRole("textbox", { name: "IBAN", exact: true });

  // A new blank in a US browser is in dollars.
  await expect(routingNumber).toBeVisible();
  await expect(iban).toHaveCount(0);

  await paymentPart.getByRole("button", { name: "More bank fields" }).tap();

  await expect(iban).toBeVisible();
  await expect(
    paymentPart.getByRole("button", { name: "More bank fields" })
  ).toHaveCount(0);
});

test.describe("in a British browser", () => {
  test.use({ locale: "en-GB" });

  test("more bank rows go under the ones the currency needs", async ({
    page
  }) => {
    await page.goto("/create");

    const paymentPart = page.getByRole("region", { name: "Payment details" });
    const bankRowOrder = () =>
      paymentPart
        .locator("[data-field^='paymentDetails.']")
        .evaluateAll(fields =>
          fields
            .map(field => field.getAttribute("data-field"))
            .filter(path =>
              [
                "bankName",
                "accountName",
                "accountNumber",
                "routingNumber",
                "iban",
                "bic",
                "sortCode"
              ].some(fieldKey => path === `paymentDetails.${fieldKey}`)
            )
        );
    const usualRows = [
      "paymentDetails.bankName",
      "paymentDetails.accountName",
      "paymentDetails.accountNumber",
      "paymentDetails.sortCode"
    ];

    await expect.poll(bankRowOrder).toEqual(usualRows);

    await paymentPart.getByRole("button", { name: "More bank fields" }).tap();

    await expect
      .poll(bankRowOrder)
      .toEqual([
        ...usualRows,
        "paymentDetails.routingNumber",
        "paymentDetails.iban",
        "paymentDetails.bic"
      ]);
  });
});

test("tapping a label on the page focuses its field in the form", async ({
  page
}) => {
  await page.goto("/create");
  await showPage(page);
  await page
    .locator('[data-paper] [data-field="client.label"]')
    .tap({ force: true });

  const toLabel = page.locator('[data-phone-form] [data-field="client.label"]');

  await expect(toLabel).toBeFocused();
  await expect(toLabel).toBeInViewport();
});

// A 1x1 transparent PNG.
const PNG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC",
  "base64"
);

// Every part of the page that isn't a field: a logo, the amount line or block
// some layouts lead with, the exchange rate line and the payment code.
function invoiceWithEveryPart(layout: string) {
  return {
    title: "Invoice",
    number: "INV-0042",
    seller: { content: "Marlow Studio" },
    client: { content: "Fernhill Press" },
    currency: "€",
    currencyCode: "EUR",
    items: [{ description: "Design work", quantity: 10, unitPrice: 80 }],
    tax: { percentage: 20, exempt: false, note: "", perLine: false },
    fees: 12,
    discounts: 10,
    currencyConversion: {
      currency: "$",
      currencyCode: "USD",
      rate: 1.1,
      date: "2026-12-20",
      source: "ECB",
      showRate: true
    },
    paymentDetails: {
      accountName: "Marlow Studio",
      iban: "DE89370400440532013000"
    },
    sections: {
      logo: true,
      discounts: true,
      tax: true,
      fees: true,
      currencyConversion: true,
      paymentDetails: true,
      paymentQrCode: true
    },
    theme: { layout }
  };
}

// Taps the middle of something on the page, as a finger would, wherever the
// tap lands in the stack of elements there.
async function tapOnPage(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded();

  const box = await target.boundingBox();

  if (!box) throw new Error("Nothing to tap");

  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

for (const layout of [
  "classic",
  "ledger",
  "columns",
  "band",
  "strip",
  "card"
]) {
  // Issue #311.
  test(`in ${layout}, tapping a part of the page that isn't a field opens its part of the form`, async ({
    page
  }) => {
    await page.goto("/create");
    await expect(page.getByRole("form", { name: "Invoice" })).toBeVisible({
      timeout: 30_000
    });
    await page.evaluate(async data => {
      await Reflect.get(window, "raseeda").createInvoice(data);
    }, invoiceWithEveryPart(layout));
    await page.locator('[data-phone-form] input[name="logo"]').setInputFiles({
      name: "logo.png",
      mimeType: "image/png",
      buffer: PNG_BYTES
    });
    await expect(
      page.locator("[data-phone-form]").getByRole("img", { name: /logo/i })
    ).toBeVisible();

    const paper = page.locator("[data-paper]");
    const targets = [
      { on: paper.getByRole("img", { name: "Invoice logo" }), area: "logo" },
      {
        on: paper.getByText(/^Exchange rate: /),
        area: "pricing",
        field: "currencyConversion.rate"
      },
      {
        on: paper.getByRole("img", { name: "Payment QR code" }),
        area: "paymentDetails"
      },
      ...(layout === "ledger" || layout === "band" || layout === "strip"
        ? [
            {
              on: paper
                .locator(
                  'p[data-field-area="pricing"], [data-field-area="pricing"] > p'
                )
                .first(),
              area: "pricing"
            }
          ]
        : [])
    ];

    for (const target of targets) {
      await showPage(page);
      await tapOnPage(page, target.on);

      await expect(
        page.locator(`[data-phone-form] [data-field-area="${target.area}"]`),
        `the ${target.area} part`
      ).toBeInViewport();

      // The exchange rate line opens at the rate, not at the top of Totals.
      if ("field" in target) {
        await expect(
          page.locator(`[data-phone-form] [data-field="${target.field}"]`)
        ).toBeFocused();
      }
    }

    // A totals label opens at itself, not at the tax rate under it.
    for (const label of ["discounts", "tax", "fees"]) {
      await showPage(page);
      await tapOnPage(page, paper.locator(`[data-field="labels.${label}"]`));

      await expect(
        page.locator(`[data-phone-form] [data-field="labels.${label}"]`)
      ).toBeFocused();
    }
  });
}

test("a totals row is typed in its own box, shown once", async ({ page }) => {
  await page.goto("/create");

  const totals = page.getByRole("region", { name: "Totals" });
  const taxRate = totals.getByRole("textbox", { name: "Tax rate" });

  await taxRate.fill("20");

  await expect(taxRate).toHaveValue("20");
  await expect(totals.getByText(/^comes to /)).toBeVisible();
  await expect(totals.getByText("Rate (%)")).toHaveCount(0);
});

test("a detail says what it is, but a line's fields keep only their labels", async ({
  page
}) => {
  await page.goto("/create");

  await expect(
    page
      .getByRole("region", { name: "Details" })
      .getByText(
        "Use each number only once, so you and your client can refer to it."
      )
  ).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "Items" })
      .getByText("Label", { exact: true })
  ).toHaveCount(0);
});

test.describe("in a narrow window with no touch screen", () => {
  test.use({ hasTouch: false, isMobile: false });

  test("the bar stays while a field is typed in, with no keyboard to make way for", async ({
    page
  }) => {
    await page.goto("/create");

    const toDetails = page.getByRole("textbox", { name: "To details" });

    await toDetails.click();
    await toDetails.fill("Globex Corp");

    await expect(toDetails).toBeFocused();
    await expect(tabBar(page)).toBeVisible();
  });
});

test("adding a part slides the form to it", async ({ page }) => {
  await page.goto("/create");

  const details = page.getByRole("region", { name: "Details" });

  await details.getByRole("button", { name: "Remove PO number" }).tap();

  const addPoNumber = details.getByRole("button", {
    name: "PO number",
    exact: true
  });

  // The button sits at the foot of the screen, so the row it adds, further up
  // the part, lands above the top of the screen.
  await addPoNumber.evaluate(button => {
    const form = button.closest("[data-phone-form]");

    if (!form) return;

    form.scrollTop +=
      button.getBoundingClientRect().bottom -
      form.getBoundingClientRect().bottom;
  });
  await addPoNumber.tap();

  await expect(
    details.getByRole("textbox", { name: "PO number", exact: true })
  ).toBeInViewport();
});

// Whether the element is in the form's view in full, above the tab bar.
function isInFormView(target: Locator) {
  return target.evaluate(element => {
    const form = element.closest("[data-phone-form]");

    if (!form) return false;

    const rect = element.getBoundingClientRect();
    const view = form.getBoundingClientRect();

    return rect.top >= view.top - 1 && rect.bottom <= view.bottom + 1;
  });
}

// The form with the button at the foot of the screen.
async function scrollToFoot(button: Locator) {
  await button.evaluate(element => {
    const form = element.closest("[data-phone-form]");

    if (!form) return;

    form.scrollTop +=
      element.getBoundingClientRect().bottom -
      form.getBoundingClientRect().bottom;
  });
}

// The frame after a tap, in which `addAndReveal` moves the form: under reduced
// motion it jumps there and then, so what's in view once that frame has passed
// is where the form ends up, with no slide to wait out.
async function afterReveal(page: Page) {
  await page.evaluate(
    () =>
      new Promise(resolve => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      })
  );
}

// Every part `utils/page-parts.ts` offers to add, by the name on its button.
const ADDABLE_PARTS = [
  { id: "logo", label: "Logo" },
  { id: "poNumber", label: "PO number" },
  { id: "supplyDate", label: "Date of supply" },
  { id: "servicePeriod", label: "Service period" },
  { id: "shipping", label: "Shipping" },
  { id: "discounts", label: "Discounts" },
  { id: "tax", label: "Tax" },
  { id: "fees", label: "Fees" },
  { id: "amountPaid", label: "Amount paid" },
  { id: "paymentDetails", label: "Payment details" },
  { id: "notes", label: "Notes" },
  { id: "terms", label: "Terms" },
  { id: "latePayment", label: "Late payment fee" },
  { id: "signature", label: "Signature" }
];

// Each is found by its id, so one the form forgot to mark would be added out
// of sight (issue #309).
test("every part that can be added comes into view when it is", async ({
  page
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/create");

  const form = page.getByRole("form", { name: "Invoice" });

  await expect(form).toBeVisible({ timeout: 30_000 });

  for (const part of ADDABLE_PARTS) {
    // Everything on but the part, so the form is as long as it gets.
    await page.evaluate(
      async sections => {
        await Reflect.get(window, "raseeda").createInvoice({
          items: [
            { description: "Design work", quantity: 10, unitPrice: 80 },
            { description: "Printing", quantity: 2, unitPrice: 40 }
          ],
          sections
        });
      },
      Object.fromEntries(
        ADDABLE_PARTS.map(other => [other.id, other.id !== part.id])
      )
    );

    const added = form.locator(`[data-form-part="${part.id}"]`);
    const add = form.getByRole("button", { name: part.label, exact: true });

    await expect(added, `${part.id} is off`).toHaveCount(0);
    await scrollToFoot(add);
    await add.tap();
    await afterReveal(page);

    await expect(added, `the ${part.id} part is marked`).toHaveCount(1);
    expect(
      await added.evaluate(element => {
        const view = element
          .closest("[data-phone-form]")
          ?.getBoundingClientRect();
        const rect = element.getBoundingClientRect();

        // A part taller than the screen starts at its top.
        return (
          view !== undefined &&
          rect.top >= view.top - 1 &&
          Math.min(rect.bottom, rect.top + view.height / 2) <= view.bottom + 1
        );
      }),
      `the ${part.id} part is in view`
    ).toBe(true);
  }
});

// A second currency also adds a converted amount to every line, far above the
// totals (issue #309).
test("adding a second currency keeps the form on its picker", async ({
  page
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/create");

  const totals = page.getByRole("region", { name: "Totals" });
  const add = totals.getByRole("button", {
    name: "Second currency",
    exact: true
  });

  await scrollToFoot(add);
  await add.tap();

  const picker = totals.locator("#total-second-currency");

  // Had the form gone to the first line, it would be there by now.
  await afterReveal(page);

  await expect(picker).toBeFocused();
  expect(await isInFormView(picker)).toBe(true);
});

test("the exchange rate is still typed with its line left off the page", async ({
  page
}) => {
  await page.goto("/create");

  const totals = page.getByRole("region", { name: "Totals" });

  await totals
    .getByRole("button", { name: "Second currency", exact: true })
    .tap();

  const rate = totals.locator('[data-field="currencyConversion.rate"]');
  const source = totals.getByRole("textbox", { name: "Source" });

  await expect(source).toBeVisible();
  await totals
    .getByRole("switch", { name: "Show the rate under the totals" })
    .tap();
  await expect(source).toHaveCount(0);

  await rate.fill("1.5");
  await rate.blur();
  await expect(rate).toHaveValue("1.50");

  await showPage(page);
  await expect(
    page.locator("[data-paper]").getByText(/^Exchange rate: /)
  ).toHaveCount(0);
});

// With a rate per line, tax also adds a rate to every line (issue #309).
test("adding tax with a rate per line takes the form to the tax row", async ({
  page
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/create");

  const totals = page.getByRole("region", { name: "Totals" });

  await totals.getByRole("switch", { name: "Rate per line" }).tap();
  await totals.getByRole("button", { name: "Remove tax" }).tap();

  const add = totals.getByRole("button", { name: "Tax", exact: true });

  await scrollToFoot(add);
  await add.tap();

  const taxRate = totals.getByRole("textbox", { name: /tax rate$/i });

  await afterReveal(page);

  expect(await isInFormView(taxRate)).toBe(true);
});

test("ways to pay are added, named, moved and removed in the form", async ({
  page
}) => {
  await page.goto("/create");

  const payment = page.getByRole("region", { name: "Payment details" });
  const addMethod = payment.getByRole("button", { name: "Add a way to pay" });
  const names = payment.locator('[data-field$=".name"]');

  await addMethod.tap();
  await expect(names.first()).toBeFocused();
  await names.first().selectOption("Venmo");
  await addMethod.tap();
  await names.last().selectOption("Other…");
  await expect(names.last()).toBeFocused();
  await names.last().fill("Cheque");

  await payment.getByRole("button", { name: "Move Cheque up" }).tap();
  await expect(names.first()).toHaveValue("Cheque");
  await expect(names.last()).toHaveValue("Venmo");

  await payment.getByRole("button", { name: "Remove Cheque" }).tap();
  await expect(names).toHaveCount(1);
  await expect(names).toHaveValue("Venmo");
});

test("a button where the bar comes back takes the tap that ends typing", async ({
  page
}) => {
  await page.goto("/create");

  const payment = page.getByRole("region", { name: "Payment details" });
  const addMethod = payment.getByRole("button", { name: "Add a way to pay" });
  const names = payment.locator('[data-field$=".name"]');

  await payment.getByRole("textbox").first().tap();
  await expect(tabBar(page)).toBeHidden();

  // At the foot of the screen, where the bar is drawn once typing ends.
  await addMethod.evaluate(button => {
    const form = button.closest("[data-phone-form]");

    if (!form) return;

    form.scrollTop +=
      button.getBoundingClientRect().bottom -
      form.getBoundingClientRect().bottom;
  });
  await addMethod.tap();

  await expect(names).toHaveCount(1);
});

test("an optional totals row is removed from the button under it", async ({
  page
}) => {
  await page.goto("/create");

  const totals = page.getByRole("region", { name: "Totals" });

  await totals.getByRole("button", { name: "Remove fees" }).tap();

  await expect(totals.getByRole("textbox", { name: "Fees" })).toHaveCount(0);
  await expect(totals.getByRole("button", { name: "Fees" })).toBeVisible();
});

test("phones get a tab bar instead of the canvas pill and panel toggles", async ({
  page
}) => {
  await page.goto("/create");
  await expect(tabBar(page)).toBeVisible();
  await expect(page.getByRole("toolbar", { name: "Canvas" })).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Show documents panel" })
  ).toBeHidden();
  await expect(tabBar(page).getByRole("tab")).toHaveText(["Edit", "Page"]);
  await expect(tabBar(page).getByRole("button")).toHaveText(["Style"]);
  await expect(tabBar(page).getByRole("tab", { name: "Edit" })).toHaveAttribute(
    "aria-selected",
    "true"
  );
});

test("Style opens a tray over the page, which keeps its zoom under it", async ({
  page
}) => {
  await page.goto("/create");

  const style = tabBar(page).getByRole("button", { name: "Style" });
  const tray = page.getByRole("region", { name: "Style" });
  const paper = page.locator("[data-paper]");

  await showPage(page);

  const pageWidth = (await paper.boundingBox())?.width ?? 0;

  await style.tap();

  // Styling shows on the page, so Style switches to it under the tray.
  await expect(tabBar(page).getByRole("tab", { name: "Page" })).toHaveAttribute(
    "aria-selected",
    "true"
  );
  await expect(tray).toBeInViewport();
  await expect(style).toHaveAttribute("aria-expanded", "true");
  await expect(tray.getByRole("tab", { name: "Layout" })).toBeFocused();

  // The page isn't zoomed out to fit above the tray; it scrolls instead, far
  // enough to bring its foot up above the tray.
  expect((await paper.boundingBox())?.width).toBeCloseTo(pageWidth, 0);

  const trayTop = (await tray.boundingBox())?.y ?? 0;

  await paper.evaluate(element => {
    const canvas = element.closest("section");

    if (canvas) canvas.scrollTop = canvas.scrollHeight;
  });
  await expect
    .poll(async () => {
      const box = await paper.boundingBox();

      return box ? box.y + box.height : Infinity;
    })
    .toBeLessThanOrEqual(trayTop);

  // The text size shows on the page as it's picked, below 16px too.
  const clientText = page.locator('[data-paper] [data-field="client.content"]');
  const textSize = () =>
    clientText.evaluate(element =>
      parseFloat(getComputedStyle(element).fontSize)
    );
  const sizes = tray.getByRole("group", { name: "Text size" });

  await tray.getByRole("tab", { name: "Text" }).tap();
  await sizes.getByRole("button", { name: "Small" }).tap();

  const smallSize = await textSize();

  expect(smallSize).toBeLessThan(16);

  await sizes.getByRole("button", { name: "Large" }).tap();
  await expect.poll(textSize).toBeGreaterThan(smallSize);

  // Each tab fits without scrolling.
  for (const name of ["Layout", "Text", "Colour", "Table"]) {
    await tray.getByRole("tab", { name }).tap();

    const panel = tray.getByRole("tabpanel");

    expect(
      await panel.evaluate(
        element => element.scrollHeight - element.clientHeight
      )
    ).toBeLessThanOrEqual(1);
  }

  // A colour's picker or code field keeps the tab bar, which the tray sits
  // on, so neither the tray nor the page under it moves.
  await tray.getByRole("tab", { name: "Colour" }).tap();

  const trayTopBefore = (await tray.boundingBox())?.y;

  for (const field of ["Text colour", "Text colour code"]) {
    await tray.getByLabel(field, { exact: true }).focus();
    await expect(tabBar(page)).toBeVisible();
    expect((await tray.boundingBox())?.y).toBe(trayTopBefore);
  }

  // Tapping the page only closes the tray: it stays on the page.
  await page
    .locator('[data-paper] [data-field="client.content"]')
    .tap({ force: true });

  await expect(style).toHaveAttribute("aria-expanded", "false");
  await expect(tabBar(page).getByRole("tab", { name: "Page" })).toHaveAttribute(
    "aria-selected",
    "true"
  );

  await style.tap();
  await page.keyboard.press("Escape");

  await expect(style).toHaveAttribute("aria-expanded", "false");
  await expect(style).toBeFocused();
});

test("the document list is the screen the editor is pushed over", async ({
  page
}) => {
  await page.goto("/create");
  await page.getByRole("textbox", { name: "To details" }).fill("Globex Corp");
  await showPhoneLibrary(page);

  const library = phoneLibrary(page);

  await expect(library).not.toHaveAttribute("inert");

  for (const name of ["Documents", "Templates"]) {
    const button = library
      .getByRole("group", { name: "Library" })
      .getByRole("button", { name });

    await expect(button).toBeInViewport();
    await expect
      .poll(async () => (await button.boundingBox())?.height)
      .toBeGreaterThanOrEqual(44);
  }

  // The invoice just left is written as the list shows, so its row is there.
  const row = library.getByRole("button", { name: /Globex Corp/ }).first();

  await expect(row).toHaveAttribute("aria-current", "true");

  await row.tap();

  await expect(library).toHaveAttribute("inert", "");
  await expect(page.getByRole("textbox", { name: "To details" })).toHaveValue(
    "Globex Corp"
  );

  // Opening it from the list added a step, so the browser's back returns to
  // the list rather than leaving the editor.
  await page.goBack();

  await expect(library).not.toHaveAttribute("inert");
  await expect(page).toHaveURL(/\/create$/);

  await page.goForward();

  await expect(library).toHaveAttribute("inert", "");
});

test("New invoice from the list opens the next invoice at its top", async ({
  page
}) => {
  await page.goto("/create");
  await page.getByRole("textbox", { name: "To details" }).fill("Globex Corp");
  await showPage(page);
  await newInvoiceOnPhone(page);

  await expect(tabBar(page).getByRole("tab", { name: "Edit" })).toHaveAttribute(
    "aria-selected",
    "true"
  );
  await expect(page.getByRole("textbox", { name: "To details" })).toHaveValue(
    ""
  );
  await expect(page.getByLabel("Invoice title")).toBeInViewport();
  // Numbered after the one just left in the library, not INV-0001 again.
  await expect(page.getByLabel("Invoice No.", { exact: true })).toHaveValue(
    "INV-0002"
  );

  // New invoice again from this untouched blank goes back to it rather than
  // starting another, so the form is still where it was scrolled to (another
  // invoice would open at its top).
  const form = page.locator("[data-phone-form]");

  await form.evaluate(scroller => scroller.scrollTo({ top: 300 }));
  await newInvoiceOnPhone(page);

  expect(await form.evaluate(scroller => scroller.scrollTop)).toBeGreaterThan(
    0
  );
});

test("a receipt's Amount paid reads the total until one is typed, as it prints (issue #283)", async ({
  page
}) => {
  await page.goto("/create");

  const form = page.getByRole("form", { name: "Invoice" });

  await form.getByRole("button", { name: /^Type, language and paper/ }).tap();
  await form.getByLabel("Type", { exact: true }).selectOption("receipt");
  await form.getByRole("textbox", { name: "Unit Price, item 1" }).fill("500");

  const paid = form
    .getByRole("region", { name: "Totals" })
    .getByRole("textbox", { name: "Amount paid", exact: true });

  await expect(paid).toHaveValue("$500.00");

  await paid.fill("200");
  await paid.blur();
  await expect(paid).toHaveValue("$200.00");
});

// Its figure used to be selected a frame after the focus, which took the focus
// back from whoever had left by then (issue #328).
test("a totals box left straight away stays left", async ({ page }) => {
  await page.goto("/create");

  const form = page.getByRole("form", { name: "Invoice" });

  await form.getByRole("button", { name: /^Type, language and paper/ }).tap();
  await form.getByLabel("Type", { exact: true }).selectOption("receipt");

  const paid = form
    .getByRole("region", { name: "Totals" })
    .getByRole("textbox", { name: "Amount paid", exact: true });

  await paid.evaluate(async input => {
    input.focus();
    input.blur();

    for (let i = 0; i < 3; i++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
  });

  await expect(paid).not.toBeFocused();

  // A tap still selects the figure, so typing replaces it.
  await paid.fill("500");
  await paid.blur();
  await paid.tap();
  await page.keyboard.type("200");
  await expect(paid).toHaveValue("$200");
});

test("the setup choices sit in the form", async ({ page }) => {
  await page.goto("/create");

  const form = page.getByRole("form", { name: "Invoice" });

  await form.getByRole("button", { name: /^Type, language and paper/ }).tap();
  await form.getByLabel("Type", { exact: true }).selectOption("quote");

  await expect(page.getByLabel("Invoice title")).toHaveValue("Quote");

  for (const name of [
    "Language",
    "Paper",
    "Date format",
    "Number format",
    "Symbol"
  ]) {
    await expect(form.getByLabel(name, { exact: true })).toBeVisible();
  }
});

test("a tap outside an open menu only closes it", async ({ page }) => {
  await page.goto("/create");

  const pageTab = tabBar(page).getByRole("tab", { name: "Page" });
  const box = await pageTab.boundingBox();

  if (!box) throw new Error("The Page tab isn't shown");

  await page.getByRole("button", { name: "Document menu" }).tap();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);

  await expect(page.getByRole("menu")).toBeHidden();
  await expect(pageTab).toHaveAttribute("aria-selected", "false");
});

test("a phone opens to the form even when Preview was left on", async ({
  page
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("editor-mode", JSON.stringify("preview"))
  );
  await page.goto("/create");

  await expect(
    page.getByRole("textbox", { name: "To details" })
  ).toBeEditable();
});

// How two screenshots of the same size compare, worked out in the page's own
// canvas: the mean difference per channel (0 to 255) between them, and how
// sharp each is, as the mean change between neighbouring pixels. A stretched
// copy of a smaller page loses a quarter or more of its sharpness, while
// text drawn again at the same zoom only differs in its anti-aliasing.
async function compareImages(page: Page, first: Buffer, second: Buffer) {
  return await page.evaluate(
    async ([firstBase64, secondBase64]) => {
      async function readPixels(base64: string) {
        const image = await createImageBitmap(
          await (await fetch(`data:image/png;base64,${base64}`)).blob()
        );
        const canvas = new OffscreenCanvas(image.width, image.height);
        const context = canvas.getContext("2d");

        if (!context) throw new Error("No 2D canvas");

        context.drawImage(image, 0, 0);

        return context.getImageData(0, 0, image.width, image.height);
      }

      function sharpness({ data, width, height }: ImageData) {
        let total = 0;

        for (let y = 0; y < height - 1; y++) {
          for (let x = 0; x < width - 1; x++) {
            const i = (y * width + x) * 4;

            total +=
              Math.abs(data[i] - data[i + 4]) +
              Math.abs(data[i] - data[i + width * 4]);
          }
        }

        return total / (width * height);
      }

      const [pixelsA, pixelsB] = await Promise.all([
        readPixels(firstBase64),
        readPixels(secondBase64)
      ]);
      let total = 0;

      for (let i = 0; i < pixelsA.data.length; i++) {
        total += Math.abs(pixelsA.data[i] - pixelsB.data[i]);
      }

      return {
        difference: total / pixelsA.data.length,
        sharpness: [sharpness(pixelsA), sharpness(pixelsB)]
      };
    },
    [first.toString("base64"), second.toString("base64")] as const
  );
}

test("a pinch zooms the page sharp the whole way, not just once it ends", async ({
  page,
  browserName
}) => {
  test.skip(
    browserName !== "chromium",
    "Two-finger touches are sent through Chrome DevTools"
  );

  await page.goto("/create");
  await showPage(page);

  const cdp = await page.context().newCDPSession(page);
  const desk = page.locator("main section").first();
  const box = await desk.boundingBox();

  if (!box) throw new Error("The desk has no box");

  // Pinched over the line items, so there's text to judge the sharpness by.
  const items = await page
    .locator('[data-paper] [data-field-area="items"]')
    .boundingBox();

  if (!items) throw new Error("The line items have no box");

  const centre = {
    x: box.x + box.width / 2,
    y: items.y + items.height / 2
  };
  const fingers = (spread: number) => [
    { x: centre.x - spread, y: centre.y, id: 0 },
    { x: centre.x + spread, y: centre.y, id: 1 }
  ];

  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: fingers(40)
  });

  for (let spread = 50; spread <= 120; spread += 10) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: fingers(spread)
    });
    await page.evaluate(
      () => new Promise(resolve => requestAnimationFrame(resolve))
    );
  }

  // Mid-pinch: the page is scaled by a plain 2D transform that's never
  // given its own layer (which would be stretched rather than redrawn), and
  // the desk doesn't scroll under the fingers.
  const midPinch = await page.locator("[data-paper]").evaluate(paper => {
    const sizer = paper.parentElement;
    const section = sizer?.parentElement;

    return {
      transform: sizer ? getComputedStyle(sizer).transform : "",
      willChange: sizer ? getComputedStyle(sizer).willChange : "",
      overflow: section ? getComputedStyle(section).overflow : ""
    };
  });

  expect(midPinch.transform).toMatch(/^matrix\(/);
  expect(midPinch.willChange).toBe("auto");
  expect(midPinch.overflow).toBe("hidden");

  const duringPinch = await page.screenshot({ clip: box });

  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: []
  });
  await expect.poll(() => pageScale(page)).toBeGreaterThan(0.9);
  await page.evaluate(
    () => new Promise(resolve => requestAnimationFrame(resolve))
  );

  const afterPinch = await page.screenshot({ clip: box });

  // What the pinch showed is what it settled on: drawn in the same place, and
  // as sharp, not a stretched, blurry copy of the smaller page.
  const { difference, sharpness } = await compareImages(
    page,
    duringPinch,
    afterPinch
  );
  const [sharpnessDuring, sharpnessAfter] = sharpness;

  expect(difference).toBeLessThan(2);
  expect(sharpnessDuring / sharpnessAfter).toBeGreaterThan(0.95);
  await expect(desk).toHaveCSS("overflow", "auto");
});

// The tray only shows over the Page tab, so opening it from the form goes
// there, as the bar's Style button does (issue #310).
test("quick actions' Show inspector opens the Style tray from the form", async ({
  page
}) => {
  await page.goto("/create");
  await expect(page.getByRole("form", { name: "Invoice" })).toBeVisible({
    timeout: 30_000
  });
  await page.keyboard.press("ControlOrMeta+k");

  const palette = page.getByRole("dialog", { name: "Quick actions" });

  await palette.getByRole("option", { name: "Show inspector" }).tap();

  await expect(page.locator("#phone-style-tray")).not.toHaveAttribute("inert");
  await expect(page.locator("#phone-tab-page")).toHaveAttribute(
    "aria-selected",
    "true"
  );
  await expect(page.locator("#phone-style-button")).toHaveAttribute(
    "aria-expanded",
    "true"
  );
});

// The wide editor's panels and the phone's screens are told apart: the
// inspector a wide window leaves open isn't the Style tray (issue #310).
test.describe("a window that crosses 768px", () => {
  test.use({ viewport: { width: 844, height: 390 } });

  test("turning a wide editor upright opens the form, the tray closed", async ({
    page
  }) => {
    await page.goto("/create");

    const inspector = page.getByRole("complementary", { name: "Inspector" });

    await expect(inspector).not.toHaveAttribute("inert");
    await page.getByLabel("Invoice title").fill("Rotated");

    await page.setViewportSize({ width: 390, height: 844 });

    await expect(page.getByRole("form", { name: "Invoice" })).toBeVisible();
    await expect(page.locator("#phone-style-tray")).toHaveAttribute("inert");
    await expect(page.locator("#phone-style-button")).toHaveAttribute(
      "aria-expanded",
      "false"
    );
    await expect(page.locator("#phone-tab-form")).toHaveAttribute(
      "aria-selected",
      "true"
    );
    // Marked as the tab in use, as it isn't while the tray is open.
    await expect(page.locator("#phone-tab-form")).toHaveClass(/text-brand-600/);

    await page.setViewportSize({ width: 844, height: 390 });

    await expect(inspector).not.toHaveAttribute("inert");
    await expect(page.getByLabel("Invoice title")).toHaveValue("Rotated");
  });

  // An iPhone 12 or later is 844px wide on its side, so turning it crosses
  // 768px and back.
  test("a phone turned on its side and back keeps its Page tab and Style tray", async ({
    page
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/create");
    await page.locator("#phone-style-button").tap();
    await expect(page.locator("#phone-style-tray")).not.toHaveAttribute(
      "inert"
    );

    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.locator("[data-paper]")).toBeVisible();
    // Closing the inspector there is remembered for the wide editor only.
    await page.getByRole("button", { name: "Hide inspector" }).click();
    await page.setViewportSize({ width: 390, height: 844 });

    await expect(page.locator("#phone-tab-page")).toHaveAttribute(
      "aria-selected",
      "true"
    );
    await expect(page.locator("#phone-style-tray")).not.toHaveAttribute(
      "inert"
    );
    await expect(page.getByRole("form", { name: "Invoice" })).toHaveCount(0);

    await page.setViewportSize({ width: 844, height: 390 });

    await expect(
      page.getByRole("complementary", { name: "Inspector" })
    ).toHaveAttribute("inert");
  });

  test("a phone turned on its side and back is still on its document list", async ({
    page
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/create");
    await showPhoneLibrary(page);

    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.locator("[data-paper]")).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });

    await expect(phoneLibrary(page)).toBeVisible();
    await expect(phoneLibrary(page)).not.toHaveAttribute("inert");
  });
});
