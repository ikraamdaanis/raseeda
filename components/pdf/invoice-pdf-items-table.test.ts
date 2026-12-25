import { beforeAll, describe, expect, it } from "vitest";
import {
  readPdfText,
  registerPdfFontsFromDisk,
  renderInvoicePdf
} from "~/components/pdf/pdf-test-kit";
import { invoiceDefault } from "~/stores/invoice-store";
import type { Invoice, InvoiceLayout } from "~/types";

beforeAll(registerPdfFontsFromDisk);

function invoiceWithItems(
  descriptions: string[],
  overrides: Partial<Invoice> = {},
  layout: InvoiceLayout = "classic"
): Invoice {
  return {
    ...invoiceDefault,
    theme: { ...invoiceDefault.theme, layout },
    seller: { ...invoiceDefault.seller, content: "Juniper Studio Ltd" },
    client: { ...invoiceDefault.client, content: "Brightwater Cafe" },
    items: descriptions.map((description, index) => ({
      id: String(index),
      description,
      quantity: 1,
      unit: "",
      unitPrice: 10 + index
    })),
    ...overrides
  };
}

function deliverables(count: number) {
  return Array.from(
    { length: count },
    (_, index) => `- deliverable ${index + 1}.`
  );
}

describe("the PDF's line items", () => {
  // Every row was unbreakable, and react-pdf drops what an unbreakable row
  // can't fit on its page: 41 of 70 lines printed (issue #296).
  it.each([
    ["Letter", "classic"],
    ["A4", "card"],
    ["A4", "ledger"]
  ] as const)(
    "prints every line of a row taller than the page (%s, %s)",
    async (paperSize, layout) => {
      const lines = deliverables(70);
      const { pages, runs } = await readPdfText(
        await renderInvoicePdf(
          invoiceWithItems(
            ["First", lines.join("\n"), "Last"],
            { paperSize },
            layout
          )
        )
      );
      const printed = runs.map(run => run.text.trim());

      expect(pages).toBe(2);
      expect(lines.filter(line => !printed.includes(line))).toEqual([]);
      expect(printed).toContain("Last");
    },
    60_000
  );

  it("prints a row several pages tall", async () => {
    const lines = deliverables(150);
    const { runs } = await readPdfText(
      await renderInvoicePdf(invoiceWithItems([lines.join("\n")]))
    );
    const printed = runs.map(run => run.text.trim());

    expect(lines.filter(line => !printed.includes(line))).toEqual([]);
  }, 60_000);

  it("still moves an ordinary row to the next page whole", async () => {
    const descriptions = Array.from({ length: 40 }, (_, index) =>
      [1, 2, 3, 4].map(line => `Row ${index + 1}, line ${line}.`).join("\n")
    );
    const { pages, runs } = await readPdfText(
      await renderInvoicePdf(invoiceWithItems(descriptions))
    );
    const split = descriptions.filter(description => {
      const linePages = description
        .split("\n")
        .map(line => runs.find(run => run.text.trim() === line)?.page);

      return new Set(linePages).size !== 1 || linePages.includes(undefined);
    });

    expect(pages).toBeGreaterThan(2);
    expect(split).toEqual([]);
  }, 60_000);
});
