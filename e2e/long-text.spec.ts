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
