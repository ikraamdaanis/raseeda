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

  // The header repeats on every page, so nothing kept it with the first
  // row: it printed alone at the foot of a page with room for it and no
  // more (issue #298).
  it("never leaves the header alone at the foot of a page", async () => {
    const alone: number[] = [];

    for (let lineCount = 28; lineCount <= 38; lineCount++) {
      const { runs } = await readPdfText(
        await renderInvoicePdf(
          invoiceWithItems(["Row one", "Row two", "Row three"], {
            paperSize: "Letter",
            client: { ...invoiceDefault.client, content: "" },
            seller: {
              ...invoiceDefault.seller,
              content: Array.from(
                { length: lineCount },
                (_, index) => `Address line ${index + 1}`
              ).join("\n")
            }
          })
        )
      );
      const headerPages = runs
        .filter(run => run.text === "Quantity")
        .map(run => run.page);
      const rowPages = runs
        .filter(run => run.text.startsWith("Row "))
        .map(run => run.page);

      if (headerPages.some(page => !rowPages.includes(page))) {
        alone.push(lineCount);
      }
    }

    expect(alone).toEqual([]);
  }, 120_000);

  // The room asked for left out the lines under the header and the first
  // row, so where the two fitted to within a point the header still printed
  // alone.
  it("counts the rules under the header and the first row", async () => {
    const { runs } = await readPdfText(
      await renderInvoicePdf({
        ...invoiceWithItems(
          ["Row one", "Row two", "Row three"],
          {
            paperSize: "Letter",
            seller: { ...invoiceDefault.seller, content: "Seller" },
            client: {
              ...invoiceDefault.client,
              content: Array.from(
                { length: 36 },
                (_, index) => `Client line ${index + 1}`
              ).join("\n")
            }
          },
          "ledger"
        ),
        theme: { ...invoiceDefault.theme, layout: "ledger", size: "small" }
      })
    );
    const pagesOf = (isMatch: (text: string) => boolean) =>
      Array.from(
        new Set(runs.filter(run => isMatch(run.text)).map(run => run.page))
      );

    expect(pagesOf(text => text === "Quantity")).toEqual(
      pagesOf(text => text.startsWith("Row "))
    );
  }, 60_000);

  // The table's bottom border comes after its last row. Where the row fitted
  // a page and the border didn't, the table carried on to the next page with
  // its header and no rows.
  it("never repeats the header over a page with none of its rows", async () => {
    const alone: number[] = [];
    const firstRow = Array.from(
      { length: 12 },
      (_, index) => `Row one, line ${index + 1}`
    ).join("\n");

    for (let lineCount = 16; lineCount <= 26; lineCount++) {
      const { runs } = await readPdfText(
        await renderInvoicePdf(
          invoiceWithItems(
            [firstRow, "Row two", "Row three"],
            {
              paperSize: "Letter",
              client: { ...invoiceDefault.client, content: "" },
              seller: {
                ...invoiceDefault.seller,
                content: Array.from(
                  { length: lineCount },
                  (_, index) => `Address line ${index + 1}`
                ).join("\n")
              }
            },
            "columns"
          )
        )
      );
      const headerPages = runs
        .filter(run => run.text === "Quantity")
        .map(run => run.page);
      const rowPages = runs
        .filter(run => run.text.startsWith("Row "))
        .map(run => run.page);

      if (headerPages.some(page => !rowPages.includes(page))) {
        alone.push(lineCount);
      }
    }

    expect(alone).toEqual([]);
  }, 120_000);

  it.each([40, 120])(
    "repeats the header on every page of %i rows",
    async rowCount => {
      const { pages, runs } = await readPdfText(
        await renderInvoicePdf(
          invoiceWithItems(
            Array.from({ length: rowCount }, (_, index) => `Row ${index + 1}.`)
          )
        )
      );
      const rowPages = new Set(
        runs.filter(run => /^Row \d+\.$/.test(run.text)).map(run => run.page)
      );
      const headerPages = new Set(
        runs.filter(run => run.text === "Quantity").map(run => run.page)
      );

      expect(pages).toBeGreaterThan(1);
      expect(runs.filter(run => /^Row \d+\.$/.test(run.text))).toHaveLength(
        rowCount
      );
      expect([...headerPages]).toEqual([...rowPages]);
    },
    60_000
  );
});
