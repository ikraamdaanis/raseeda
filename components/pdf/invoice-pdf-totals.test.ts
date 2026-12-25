import { beforeAll, describe, expect, it } from "vitest";
import {
  readPdfText,
  registerPdfFontsFromDisk,
  renderInvoicePdf
} from "~/components/pdf/pdf-test-kit";
import { DEFAULT_INVOICE_SECTIONS, INVOICE_LAYOUTS } from "~/schema/invoice";
import { invoiceDefault } from "~/stores/invoice-store";
import type { Invoice, InvoiceLayout } from "~/types";
import { PDF_PAGE_PADDING } from "~/utils/pdf-styles";

beforeAll(registerPdfFontsFromDisk);

const TOTAL_LABEL = "Total amount payable (incl. VAT)";
const LONG_LABEL =
  "Zwischensumme ohne Umsatzsteuer und Versandkosten netto für Leistungen im vierten Quartal 2026 gemäß Rahmenvertrag";

function invoiceWithLabels(layout: InvoiceLayout, subtotal: string): Invoice {
  return {
    ...invoiceDefault,
    theme: { ...invoiceDefault.theme, layout },
    items: [
      { id: "a", description: "Design", quantity: 1, unit: "", unitPrice: 50 }
    ],
    labels: { ...invoiceDefault.labels, subtotal, total: TOTAL_LABEL },
    tax: { ...invoiceDefault.tax, percentage: 19 },
    sections: { ...DEFAULT_INVOICE_SECTIONS, tax: true }
  };
}

// The totals' rows as printed: the last run of each text, since a layout may
// repeat what is owed above the table.
async function readTotals(invoice: Invoice) {
  const { runs } = await readPdfText(await renderInvoicePdf(invoice));

  return {
    runs,
    find: (text: string) => {
      const run = runs.filter(candidate => candidate.text === text).at(-1);

      if (!run) throw new Error(`The PDF doesn't print "${text}"`);

      return run;
    }
  };
}

describe("the PDF's totals", () => {
  // The label's column was capped at half of a box only as wide as its own
  // text, so a longer label ran under its figure (issue #295).
  it.each(INVOICE_LAYOUTS)(
    "keeps a longer label clear of its amount (%s)",
    async layout => {
      const { find } = await readTotals(invoiceWithLabels(layout, "Subtotal"));
      const label = find(TOTAL_LABEL);
      const value = find("$59.50 USD");

      expect(value.left - label.right).toBeGreaterThan(20);
      // Every label ends at the same place, left of the widest figure.
      expect(find("Subtotal").right).toBeCloseTo(label.right, 0);
      expect(find("$50.00").right).toBeCloseTo(value.right, 0);
    },
    60_000
  );

  it.each(INVOICE_LAYOUTS)(
    "wraps a label too long for one line beside its amount (%s)",
    async layout => {
      const { runs, find } = await readTotals(
        invoiceWithLabels(layout, LONG_LABEL)
      );
      const value = find("$50.00");
      const labelLines = runs.filter(
        run => run.text !== LONG_LABEL && LONG_LABEL.includes(run.text.trim())
      );

      expect(labelLines.length).toBeGreaterThan(1);
      expect(labelLines.map(run => run.text.trim()).join(" ")).toBe(LONG_LABEL);

      for (const line of labelLines) {
        expect(line.left).toBeGreaterThanOrEqual(PDF_PAGE_PADDING);
        expect(value.left - line.right).toBeGreaterThan(20);
      }
    },
    60_000
  );

  // The rate line has no margin under it as a row has, so the card's foot
  // closed 4pt under it where the band's box, and the page, leave 9 (issue
  // #292).
  it("leaves the card's foot as much room under the rate line as the band's box", async () => {
    const gapUnderRate = async (layout: InvoiceLayout) => {
      const { runs, find } = await readTotals({
        ...invoiceDefault,
        theme: { ...invoiceDefault.theme, layout },
        currency: "€",
        currencyCode: "EUR",
        items: [
          { id: "a", description: "Work", quantity: 1, unit: "", unitPrice: 9 }
        ],
        currencyConversion: {
          ...invoiceDefault.currencyConversion,
          currency: "$",
          currencyCode: "USD",
          rate: 1.08,
          date: "2026-11-26",
          showRate: true
        },
        notes: { label: "Notes", content: "Thank you." },
        sections: {
          ...DEFAULT_INVOICE_SECTIONS,
          currencyConversion: true,
          notes: true
        }
      });
      const rate = runs.find(run => run.text.startsWith("Exchange rate"));

      if (!rate) throw new Error("The PDF doesn't print the rate line");

      return find("Notes").top - rate.bottom;
    };

    // The card's border is the one point between them.
    expect(await gapUnderRate("card")).toBeCloseTo(
      (await gapUnderRate("band")) + 1,
      1
    );
  }, 60_000);

  it("prints the converted amounts with the rate line left off", async () => {
    const { runs } = await readTotals({
      ...invoiceDefault,
      currency: "£",
      currencyCode: "GBP",
      items: [
        { id: "a", description: "Work", quantity: 1, unit: "", unitPrice: 100 }
      ],
      currencyConversion: {
        ...invoiceDefault.currencyConversion,
        currency: "$",
        currencyCode: "USD",
        rate: 1.25,
        showRate: false
      },
      sections: { ...DEFAULT_INVOICE_SECTIONS, currencyConversion: true }
    });
    const texts = runs.map(run => run.text);

    expect(texts.join(" ")).toContain("$125.00");
    expect(texts.some(text => text.startsWith("Exchange rate"))).toBe(false);
  }, 60_000);
});
