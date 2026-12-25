import { beforeAll, describe, expect, it } from "vitest";
import {
  readPdfText,
  registerPdfFontsFromDisk,
  renderInvoicePdf
} from "~/components/pdf/pdf-test-kit";
import { DEFAULT_INVOICE_SECTIONS, INVOICE_LAYOUTS } from "~/schema/invoice";
import { invoiceDefault } from "~/stores/invoice-store";
import type { Invoice, InvoiceLayout } from "~/types";

beforeAll(registerPdfFontsFromDisk);

const LONG_TITLE = "Rechnung für Beratungsleistungen im vierten Quartal 2026";

// The stamp's border and padding round its word, and a little air.
const STAMP_FRAME = 9;

// A 1px PNG: the logo only has to take its place in the header.
const LOGO =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function paidInvoice(layout: InvoiceLayout, title: string): Invoice {
  return {
    ...invoiceDefault,
    theme: { ...invoiceDefault.theme, layout },
    title,
    image: LOGO,
    items: [
      { id: "a", description: "Advice", quantity: 1, unit: "", unitPrice: 100 }
    ],
    amountPaid: 100,
    sections: {
      ...DEFAULT_INVOICE_SECTIONS,
      logo: true,
      amountPaid: true,
      paidStamp: true
    }
  };
}

// Whether the run is one or more whole words of the title.
function isPartOf(title: string, text: string) {
  return ` ${title} `.includes(` ${text.trim()} `);
}

async function readTitle(invoice: Invoice) {
  const { runs } = await readPdfText(await renderInvoicePdf(invoice));
  // The stamp's letters are spaced, and come back with spaces between them.
  const stamp = runs.find(run => run.text.replaceAll(" ", "") === "PAID");

  if (!stamp) throw new Error("The PDF has no PAID stamp");

  return {
    stamp,
    titleLines: runs.filter(
      run => run.top < stamp.bottom + 60 && isPartOf(invoice.title, run.text)
    )
  };
}

describe("the PDF's title", () => {
  // The title kept its whole width however long it was, so the stamp was
  // printed over its words (issue #299).
  it.each(INVOICE_LAYOUTS)(
    "wraps a long title clear of the PAID stamp (%s)",
    async layout => {
      const { stamp, titleLines } = await readTitle(
        paidInvoice(layout, LONG_TITLE)
      );

      expect(titleLines.map(line => line.text.trim()).join(" ")).toBe(
        LONG_TITLE
      );

      for (const line of titleLines) {
        expect(line.right).toBeLessThanOrEqual(stamp.left - STAMP_FRAME);
      }
    },
    60_000
  );

  it.each(INVOICE_LAYOUTS)(
    "keeps the stamp beside a short title (%s)",
    async layout => {
      const { stamp, titleLines } = await readTitle(
        paidInvoice(layout, "Invoice")
      );

      expect(titleLines).toHaveLength(1);
      expect(stamp.left - titleLines[0].right).toBeLessThan(30);
      expect(stamp.left - titleLines[0].right).toBeGreaterThan(STAMP_FRAME);
    },
    60_000
  );
});
