import { beforeAll, describe, expect, it } from "vitest";
import {
  readPdfText,
  registerPdfFontsFromDisk,
  renderInvoicePdf
} from "~/components/pdf/pdf-test-kit";
import { DEFAULT_INVOICE_SECTIONS, INVOICE_LAYOUTS } from "~/schema/invoice";
import { invoiceDefault } from "~/stores/invoice-store";
import type { Invoice, InvoiceLayout } from "~/types";
import { buildInvoiceViewModel } from "~/utils/build-invoice-view-model";
import { calculateInvoiceTotals } from "~/utils/calculate-invoice-totals";
import { PDF_PAGE_PADDING, PDF_PAGE_SIZES } from "~/utils/pdf-styles";

beforeAll(registerPdfFontsFromDisk);

const PARAGRAPH =
  "Thank you for the modernisation work completed this quarter. Payment is expected by 30 November, and the remaining deliverables will follow in the subsequent instalment according to the agreed schedule of responsibilities and internationalisation requirements.";
const LONG_ADDRESS = `https://pay.example.com/${"a1b2c3d4e5".repeat(18)}`;
const LONG_WORD = "Kleinunternehmerregelung";
const WIDE_LETTERS = "W".repeat(20);
const PAYMENT_LINK =
  "https://checkout.example.com/pay/invoices/2026/INV-0043/session/7f3a9c1e5b2d4f6a8c0e?currency=eur&ref=invoice-email";

// Free text in every part that takes it: paragraphs, and the long unbroken
// strings an invoice carries.
function wordyInvoice(layout: InvoiceLayout): Invoice {
  return {
    ...invoiceDefault,
    theme: { ...invoiceDefault.theme, layout },
    number: "PROJECT-ALPHA-000123-EXTENDED-REFERENCE",
    poNumber: "PO-2026-000000123456789-ABCDEFGH",
    seller: {
      ...invoiceDefault.seller,
      content:
        "Juniper Studio Ltd\naccounts.receivable.department@juniper-studio-limited.example.co.uk"
    },
    client: {
      ...invoiceDefault.client,
      content:
        "Brightwater Cafe\nUmsatzsteuer-Identifikationsnummer DE123456789"
    },
    items: [
      {
        id: "a",
        description:
          "Website modernisation and internationalisation of the storefront, including responsibilities",
        quantity: 1,
        unit: "",
        unitPrice: 50
      },
      {
        id: "b",
        description: LONG_ADDRESS,
        quantity: 1,
        unit: "",
        unitPrice: 20
      }
    ],
    paymentDetails: {
      ...invoiceDefault.paymentDetails,
      bankName: "Deutsche Bank Aktiengesellschaft Filiale Frankfurt",
      accountName: "Juniper Studio Ltd",
      iban: "DE89 3704 0044 0532 0130 00",
      bic: "COBADEFFXXX",
      paymentLink: PAYMENT_LINK,
      terms: PARAGRAPH
    },
    notes: { ...invoiceDefault.notes, content: `${PARAGRAPH} ${PARAGRAPH}` },
    terms: {
      ...invoiceDefault.terms,
      content: `${PARAGRAPH}\nSee ${LONG_ADDRESS}`
    },
    latePayment: { ...invoiceDefault.latePayment, content: PARAGRAPH },
    sections: {
      ...DEFAULT_INVOICE_SECTIONS,
      poNumber: true,
      paymentDetails: true,
      notes: true,
      terms: true,
      latePayment: true
    }
  };
}

// The invoice with its totals worked out, as the store keeps it.
function calculated(invoice: Invoice): Invoice {
  return { ...invoice, ...calculateInvoiceTotals(invoice) };
}

// pdf.js reads a no-break space back as it is; a figure's are compared plain.
function withPlainSpaces(text: string) {
  return text.replaceAll("\u00a0", " ");
}

// Everything the invoice was given to print, with its line ends taken out.
function sourceTextOf(invoice: Invoice) {
  return JSON.stringify(invoice).replaceAll("\\n", " ");
}

describe("the PDF's line breaks", () => {
  // react-pdf hyphenated by English patterns ("moderni-sation") and cut
  // links and numbers with a hyphen that isn't in them (issue #300). A line
  // of the PDF that is not in the invoice's own text has had one drawn in.
  it.each(INVOICE_LAYOUTS)(
    "never draws a hyphen the text doesn't have (%s)",
    async layout => {
      const invoice = wordyInvoice(layout);
      const source = sourceTextOf(invoice);
      const { runs } = await readPdfText(await renderInvoicePdf(invoice));
      const hyphenated = runs
        .map(run => run.text.trim())
        .filter(text => text.endsWith("-") && !source.includes(text));

      expect(hyphenated).toEqual([]);
    },
    60_000
  );

  it.each(INVOICE_LAYOUTS)(
    "wraps a long unbroken string inside the page (%s)",
    async layout => {
      const invoice = wordyInvoice(layout);
      const rightEdge =
        PDF_PAGE_SIZES[invoice.paperSize].width - PDF_PAGE_PADDING;
      const { runs } = await readPdfText(await renderInvoicePdf(invoice));
      const offThePage = runs
        .filter(run => run.right > rightEdge + 0.5)
        .map(run => run.text);

      expect(offThePage).toEqual([]);
    },
    60_000
  );

  // The page breaks a word only when it can't fit on a line by itself
  // (`wrap-anywhere`); any other word moves to the next line whole.
  it("moves a long word that fits its column to the next line whole", async () => {
    const { runs } = await readPdfText(
      await renderInvoicePdf({
        ...invoiceDefault,
        client: {
          ...invoiceDefault.client,
          content: `Brightwater Cafe, befreit nach der ${LONG_WORD} gemäß Paragraph 19 und der ${LONG_WORD}`
        },
        notes: {
          ...invoiceDefault.notes,
          content: `${"Wir danken für den Auftrag. ".repeat(3)}Es gilt die ${LONG_WORD} und die Steuerschuldnerschaft des Leistungsempfängers.`
        },
        sections: { ...DEFAULT_INVOICE_SECTIONS, notes: true }
      })
    );
    const text = runs.map(run => run.text).join("\n");

    expect(text.split(LONG_WORD)).toHaveLength(4);
    expect(text).toContain("Steuerschuldnerschaft");
  }, 60_000);

  it("breaks a word wider than its column, inside the column", async () => {
    const invoice: Invoice = {
      ...invoiceDefault,
      theme: { ...invoiceDefault.theme, layout: "strip" },
      number: LONG_WORD
    };
    const { runs } = await readPdfText(await renderInvoicePdf(invoice));
    const nextCell = runs.find(run => run.text === invoice.labels.invoiceDate);
    const lines = runs.filter(
      run => run.text.length > 1 && LONG_WORD.includes(run.text)
    );

    if (!nextCell) throw new Error("The strip has no issue date");

    expect(lines.length).toBeGreaterThan(1);
    expect(lines.map(line => line.text).join("")).toBe(LONG_WORD);
    expect(Math.max(...lines.map(line => line.right))).toBeLessThanOrEqual(
      nextCell.left
    );
  }, 60_000);

  // Twenty letters are few, and still wider than a details column.
  it.each(["classic", "columns", "band", "card"] as const)(
    "wraps a short string of wide letters inside the page (%s)",
    async layout => {
      const invoice: Invoice = {
        ...invoiceDefault,
        theme: { ...invoiceDefault.theme, layout, size: "large" },
        number: WIDE_LETTERS,
        poNumber: WIDE_LETTERS,
        sections: { ...DEFAULT_INVOICE_SECTIONS, poNumber: true }
      };
      const rightEdge =
        PDF_PAGE_SIZES[invoice.paperSize].width - PDF_PAGE_PADDING;
      const { runs } = await readPdfText(await renderInvoicePdf(invoice));

      expect(runs.filter(run => run.right > rightEdge + 0.5)).toEqual([]);
      expect(
        runs
          .filter(run => /^W+$/.test(run.text))
          .map(run => run.text)
          .join("")
      ).toBe(WIDE_LETTERS.repeat(2));
    },
    60_000
  );

  // A figure's spaces are no-break spaces, so it is one word however long:
  // one too long for its line moves to the next, and is never cut in two.
  it.each(["band", "strip"] as const)(
    "never splits a figure in the amount block (%s)",
    async layout => {
      const invoice = calculated({
        ...invoiceDefault,
        theme: { ...invoiceDefault.theme, layout, size: "large" },
        numberFormat: "space-comma",
        currencyPosition: "after",
        items: [
          {
            id: "a",
            description: "Licence",
            quantity: 1,
            unit: "",
            unitPrice: 98765432109876.55
          }
        ],
        currencyConversion: {
          ...invoiceDefault.currencyConversion,
          currency: "€",
          currencyCode: "EUR",
          rate: 0.9234
        },
        sections: { ...DEFAULT_INVOICE_SECTIONS, currencyConversion: true }
      });
      const total = buildInvoiceViewModel(invoice).summaryRows.find(
        row => row.isTotal
      );
      const figures = total?.value.split(" / ") ?? [];
      const { runs } = await readPdfText(await renderInvoicePdf(invoice));

      expect(figures).toHaveLength(2);

      // Each figure is whole wherever it prints: in the subtotal and total
      // rows, and in the amount block.
      for (const figure of figures) {
        expect(
          runs.filter(run =>
            withPlainSpaces(run.text).includes(withPlainSpaces(figure))
          )
        ).toHaveLength(3);
      }
    },
    60_000
  );

  it("never splits a figure typed into the notes", async () => {
    const figure = "IDR\u00a012,345,678,901,234.00";
    const { runs } = await readPdfText(
      await renderInvoicePdf({
        ...invoiceDefault,
        notes: {
          ...invoiceDefault.notes,
          content: `The agreed fee for the whole of the engagement comes to ${figure} and the deposit already received to ${figure} in all.`
        },
        sections: { ...DEFAULT_INVOICE_SECTIONS, notes: true }
      })
    );

    expect(
      runs.filter(run =>
        withPlainSpaces(run.text).includes("12,345,678,901,234.00")
      )
    ).toHaveLength(2);
  }, 60_000);

  // react-pdf reads two spaces after a word as the middle of one, and drew a
  // hyphen where a line ended there.
  it("draws no hyphen where a line ends at two spaces", async () => {
    const content = Array.from(
      { length: 40 },
      (_, index) => `Sentence number ${index} ends here.  Then`
    ).join("  ");
    const { runs } = await readPdfText(
      await renderInvoicePdf({
        ...invoiceDefault,
        client: { ...invoiceDefault.client, content: content.slice(0, 600) },
        notes: { ...invoiceDefault.notes, content },
        sections: { ...DEFAULT_INVOICE_SECTIONS, notes: true }
      })
    );

    expect(
      runs.map(run => run.text.trim()).filter(text => text.endsWith("-"))
    ).toEqual([]);
  }, 60_000);
});
