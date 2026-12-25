import { expect, test } from "./fixtures";
import { gotoEditorSettled } from "./helpers";

// Text with nowhere to break (a web address, a long reference) wraps inside
// the page in Preview, as the PDF wraps it, instead of being cut off at its
// field's edge or pushing its column wider (issue #300).

const LONG_ADDRESS = `https://pay.example.com/${"a1b2c3d4e5".repeat(18)}`;
const LONG_NUMBER = "PROJECT-ALPHA-000123-EXTENDED-REFERENCE-2026";

for (const layout of ["classic", "ledger", "columns", "strip"]) {
  test(`Preview wraps long unbroken text inside the page (${layout})`, async ({
    page
  }) => {
    await gotoEditorSettled(page);
    await page.evaluate(
      async data => {
        const api = Reflect.get(window, "raseeda");

        await api.createInvoice(data);
      },
      {
        theme: { layout },
        number: LONG_NUMBER,
        seller: { content: "Marlow Studio" },
        client: { content: `Fernhill Press\n${LONG_ADDRESS}` },
        items: [{ description: "Design", quantity: 1, unitPrice: 50 }],
        paymentDetails: {
          paymentLink: LONG_ADDRESS,
          methods: [{ id: "m", name: "PayPal", detail: LONG_ADDRESS }]
        },
        sections: { paymentDetails: true }
      }
    );
    await expect(page.locator("[data-paper] textarea").first()).toHaveValue(
      /Marlow Studio/
    );
    await page
      .getByRole("group", { name: "Mode" })
      .getByRole("button", { name: "Preview" })
      .click();

    const paper = page.locator("[data-paper]");

    await expect(
      paper.locator('[data-field="paymentDetails.paymentLink"]')
    ).toHaveText(LONG_ADDRESS);

    // Every field shows all of its text and ends inside the page's margin.
    const cutOff = await paper.evaluate(element => {
      const paperBox = element.getBoundingClientRect();
      const fields = element.querySelectorAll<HTMLElement>("[data-field]");

      return Array.from(fields)
        .filter(
          field =>
            field.scrollWidth > field.clientWidth + 1 ||
            field.getBoundingClientRect().right > paperBox.right
        )
        .map(field => field.dataset.field);
    });

    expect(cutOff).toEqual([]);
  });
}

// A title too long for its line is cut off by an input; Preview prints it on
// as many lines as the PDF does, clear of the PAID stamp (issue #299).
test("Preview wraps a long title clear of the PAID stamp", async ({ page }) => {
  const title = "Rechnung für Beratungsleistungen im vierten Quartal 2026";

  await gotoEditorSettled(page);
  await page.evaluate(
    async data => {
      const api = Reflect.get(window, "raseeda");

      await api.createInvoice(data);
    },
    {
      title,
      seller: { content: "Marlow Studio" },
      items: [{ description: "Advice", quantity: 1, unitPrice: 100 }],
      amountPaid: 100,
      sections: { amountPaid: true, paidStamp: true }
    }
  );
  await expect(page.locator("[data-paper] textarea").first()).toHaveValue(
    /Marlow Studio/
  );

  // Editing, the title is still a field to type in.
  await expect(page.getByLabel("Invoice title")).toHaveValue(title);

  await page
    .getByRole("group", { name: "Mode" })
    .getByRole("button", { name: "Preview" })
    .click();

  const printedTitle = page.locator('[data-paper] [data-field="title"]');
  const stamp = page.locator("[data-paper]").getByText("PAID", { exact: true });

  await expect(printedTitle).toHaveText(title);

  const [titleBox, stampBox, lineCount] = await Promise.all([
    printedTitle.boundingBox(),
    stamp.boundingBox(),
    printedTitle.evaluate(element => {
      const range = document.createRange();

      range.selectNodeContents(element);

      return new Set(
        Array.from(range.getClientRects()).map(rect => Math.round(rect.top))
      ).size;
    })
  ]);

  expect(lineCount).toBeGreaterThan(1);
  expect(
    await printedTitle.evaluate(
      element => element.scrollWidth <= element.clientWidth + 1
    )
  ).toBe(true);
  expect((titleBox?.x ?? 0) + (titleBox?.width ?? 0)).toBeLessThanOrEqual(
    stampBox?.x ?? 0
  );
});

// A field Preview prints as text takes the room its input took, so nothing
// under it moves when the mode changes.
test("a wrapped field is as tall in Preview as its input", async ({ page }) => {
  await gotoEditorSettled(page);
  await page.evaluate(
    async data => {
      const api = Reflect.get(window, "raseeda");

      await api.createInvoice(data);
    },
    {
      number: "INV-0043",
      seller: { content: "Marlow Studio" },
      items: [{ description: "Design", quantity: 1, unitPrice: 50 }],
      paymentDetails: {
        bankName: "Harbour Bank",
        paymentLink: "https://pay.example.com/inv-0043",
        methods: [{ id: "m", name: "PayPal", detail: "pay@marlow.example" }]
      },
      sections: { paymentDetails: true }
    }
  );
  await expect(page.locator("[data-paper] textarea").first()).toHaveValue(
    /Marlow Studio/
  );

  const fields = [
    "number",
    "paymentDetails.bankName",
    "paymentDetails.paymentLink",
    "paymentDetails.methods.m.detail"
  ];

  async function heights() {
    return await page.evaluate(
      paths =>
        paths.map(
          path =>
            document
              .querySelector(`[data-paper] [data-field="${path}"]`)
              ?.getBoundingClientRect().height
        ),
      fields
    );
  }

  const editing = await heights();

  await page
    .getByRole("group", { name: "Mode" })
    .getByRole("button", { name: "Preview" })
    .click();
  await expect(
    page.locator('[data-paper] p[data-field="paymentDetails.bankName"]')
  ).toHaveText("Harbour Bank");

  expect(await heights()).toEqual(editing);
});

// A unit as long as a line took the room the unit price and amount needed
// (issue #317). It wraps instead, in Preview as in the PDF.
test("Preview wraps a long unit and keeps every figure whole", async ({
  page
}) => {
  const unit =
    "per calendar month, billed in advance at the start of each quarter";

  await gotoEditorSettled(page);
  await page.evaluate(
    async data => {
      const api = Reflect.get(window, "raseeda");

      await api.createInvoice(data);
    },
    {
      seller: { content: "Marlow Studio" },
      items: [
        { description: "Survey", quantity: 12, unit, unitPrice: 1250000.5 }
      ]
    }
  );
  await expect(page.locator("[data-paper] textarea").first()).toHaveValue(
    /Marlow Studio/
  );
  await page
    .getByRole("group", { name: "Mode" })
    .getByRole("button", { name: "Preview" })
    .click();

  const paper = page.locator("[data-paper]");
  const unitCell = paper.getByText(unit);

  await expect(unitCell).toBeVisible();

  const { lines, cutOff } = await unitCell.evaluate(element => {
    const table = element.closest('[role="table"]') ?? document.body;
    const cells = table.querySelectorAll<HTMLElement>(
      '[role="cell"] input, [role="cell"] p'
    );

    return {
      lines: Math.round(
        element.getBoundingClientRect().height /
          parseFloat(getComputedStyle(element).lineHeight)
      ),
      cutOff: Array.from(cells).filter(
        cell => cell.scrollWidth > cell.clientWidth + 1
      ).length
    };
  });

  expect(lines).toBeGreaterThan(1);
  expect(cutOff).toBe(0);
});
