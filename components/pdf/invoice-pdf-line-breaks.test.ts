import { beforeAll, describe, expect, it } from "vitest";
import {
  readPdfText,
  registerPdfFontsFromDisk,
  renderInvoicePdf
} from "~/components/pdf/pdf-test-kit";
import { DEFAULT_INVOICE_SECTIONS, INVOICE_LAYOUTS } from "~/schema/invoice";
import { invoiceDefault } from "~/stores/invoice-store";
import type { Invoice, InvoiceLayout } from "~/types";
import { PDF_PAGE_PADDING, PDF_PAGE_SIZES } from "~/utils/pdf-styles";

beforeAll(registerPdfFontsFromDisk);

const PARAGRAPH =
  "Thank you for the modernisation work completed this quarter. Payment is expected by 30 November, and the remaining deliverables will follow in the subsequent instalment according to the agreed schedule of responsibilities and internationalisation requirements.";
const LONG_ADDRESS = `https://pay.example.com/${"a1b2c3d4e5".repeat(18)}`;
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
});
