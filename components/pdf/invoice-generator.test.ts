import type { ReactElement } from "react";
import { Fragment, isValidElement } from "react";
import { describe, expect, it } from "vitest";
import { InvoicePDF } from "~/components/pdf/invoice-generator";
import { InvoicePdfItemsTable } from "~/components/pdf/invoice-pdf-items-table";
import { InvoicePdfPageNumber } from "~/components/pdf/invoice-pdf-page-number";
import { InvoicePdfPaymentDetails } from "~/components/pdf/invoice-pdf-payment-details";
import { InvoicePdfSignature } from "~/components/pdf/invoice-pdf-signature";
import { InvoicePdfTerms } from "~/components/pdf/invoice-pdf-terms";
import { PdfColumn } from "~/components/pdf/invoice-pdf-text";
import { InvoicePdfTextSection } from "~/components/pdf/invoice-pdf-text-section";
import { InvoicePdfTotals } from "~/components/pdf/invoice-pdf-totals";
import { DEFAULT_INVOICE_SECTIONS } from "~/schema/invoice";
import { invoiceDefault } from "~/stores/invoice-store";

// The document is a plain function component, so calling it gives the
// element tree without rendering a PDF.
function pageOf(invoice: typeof invoiceDefault) {
  const document = InvoicePDF({ invoice });
  const page: unknown = document.props.children;

  if (!isValidElement<{ size: unknown; children: unknown[] }>(page)) {
    throw new Error("The document has no page");
  }

  return page;
}

// What the page prints, in order: each part's variant is a plain function
// component too, so calling it gives what it draws, out of its fragment.
function printedOf(invoice: typeof invoiceDefault) {
  return pageOf(invoice).props.children.flatMap(drawBlocks);
}

// The blocks an element draws: a part's variant, a fragment and a column
// (which only says how wide its text may set) are opened, down to the components/pdf blocks, which all start with InvoicePdf.
function drawBlocks(element: unknown): ReactElement[] {
  if (Array.isArray(element)) return element.flatMap(drawBlocks);
  if (!isValidElement<{ children?: unknown }>(element)) return [];
  if (element.type === Fragment || element.type === PdfColumn) {
    return drawBlocks(element.props.children);
  }

  if (typeof element.type !== "function") return [element];
  if (element.type.name.startsWith("InvoicePdf")) return [element];

  return drawBlocks(Reflect.apply(element.type, undefined, [element.props]));
}

function pageSizeOf(paperSize: "A4" | "Letter") {
  return pageOf({ ...invoiceDefault, paperSize }).props.size;
}

describe("InvoicePDF", () => {
  it("prints on the invoice's paper size", () => {
    expect(pageSizeOf("A4")).toEqual({ width: 595.28, height: 841.89 });
    expect(pageSizeOf("Letter")).toEqual({ width: 612, height: 792 });
  });

  it("prints a switched-on signature last, at its stored image", () => {
    const last = printedOf({
      ...invoiceDefault,
      sections: { ...DEFAULT_INVOICE_SECTIONS, signature: true },
      signature: { image: "blob:signature", caption: "Jane Doe" }
    }).at(-1);

    expect(isValidElement(last) && last.type).toBe(InvoicePdfSignature);
    expect(
      isValidElement<{ imageUrl: string }>(last) && last.props.imageUrl
    ).toBe("blob:signature");
  });

  it("prints no signature while it's switched off", () => {
    const printed = printedOf({
      ...invoiceDefault,
      signature: { image: "blob:signature", caption: "Jane Doe" }
    });

    expect(printed.map(drawn => drawn.type)).toContain(InvoicePdfItemsTable);
    expect(printed.some(drawn => drawn.type === InvoicePdfSignature)).toBe(
      false
    );
  });

  it("numbers every page of a PDF that runs onto another", () => {
    expect(printedOf(invoiceDefault).map(drawn => drawn.type)).toContain(
      InvoicePdfPageNumber
    );
  });
});

describe("InvoicePdfPageNumber", () => {
  it("sits on every page and reads the page against the total", () => {
    const text: unknown = InvoicePdfPageNumber({ theme: invoiceDefault.theme });

    if (
      !isValidElement<{
        fixed: boolean;
        render: (page: { pageNumber: number; totalPages: number }) => string;
      }>(text)
    ) {
      throw new Error("The page number is not an element");
    }

    const { fixed, render } = text.props;

    expect(fixed).toBe(true);
    expect(render({ pageNumber: 2, totalPages: 3 })).toBe("2 / 3");
    expect(render({ pageNumber: 1, totalPages: 1 })).toBe("");
  });
});

describe("InvoicePdfItemsTable", () => {
  const lineItems = [
    {
      id: "a",
      description: "Design",
      quantity: "1",
      unit: "",
      unitPrice: "£10.00",
      tax: "",
      amount: "£10.00",
      convertedAmount: ""
    },
    {
      id: "b",
      description: "Build",
      quantity: "1",
      unit: "",
      unitPrice: "£10.00",
      tax: "",
      amount: "£10.00",
      convertedAmount: ""
    }
  ];
  // What the table draws: the block that keeps its header with its first
  // row, then the table itself.
  const drawn: unknown = InvoicePdfItemsTable({
    invoice: invoiceDefault,
    lineItems,
    conversion: null,
    hasTaxColumn: false
  });

  if (!isValidElement<{ children: [unknown, unknown] }>(drawn)) {
    throw new Error("The items table is not an element");
  }

  const [lead, table] = drawn.props.children;

  if (!isValidElement<{ children: [unknown, unknown[]] }>(table)) {
    throw new Error("The items table has no rows");
  }

  const [header, rows] = table.props.children;

  it("asks for room for its header and first row before it starts", () => {
    expect(
      isValidElement<{ minPresenceAhead?: number }>(lead) &&
        lead.props.minPresenceAhead
    ).toBeGreaterThan(40);
  });

  it("repeats its header on each page it continues onto", () => {
    expect(
      isValidElement<{ fixed?: boolean }>(header) && header.props.fixed
    ).toBe(true);
  });

  it("never splits an item row across pages", () => {
    expect(
      rows.map(row => isValidElement<{ wrap?: boolean }>(row) && row.props.wrap)
    ).toEqual([false, false]);
  });

  it("keeps the totals together on one page", () => {
    const totals = InvoicePdfTotals({
      invoice: invoiceDefault,
      summaryRows: [],
      conversion: null
    });

    expect(totals.props.wrap).toBe(false);
  });
});

// react-pdf moves an element to the next page for what follows it only when
// something comes before it in its parent, so each heading sits straight on
// the page, in a fragment, and asks for room under it.
describe("a section heading", () => {
  function headingOf(section: unknown) {
    if (
      !isValidElement<{ children: unknown[] }>(section) ||
      section.type !== Fragment
    ) {
      throw new Error("The section isn't a fragment");
    }

    const heading = section.props.children.at(0);

    return isValidElement<{ minPresenceAhead?: number; children: unknown }>(
      heading
    )
      ? heading.props
      : null;
  }

  it("keeps to the first lines of the notes", () => {
    const heading = headingOf(
      InvoicePdfTextSection({
        theme: invoiceDefault.theme,
        label: "Notes",
        content: "Thank you for your business."
      })
    );

    expect(heading?.children).toBe("Notes");
    expect(heading?.minPresenceAhead).toBeGreaterThan(0);
  });

  it("keeps to the first lines of the terms", () => {
    const heading = headingOf(
      InvoicePdfTerms({
        invoice: {
          ...invoiceDefault,
          terms: { ...invoiceDefault.terms, content: "Pay within 30 days." }
        }
      })
    );

    expect(heading?.minPresenceAhead).toBeGreaterThan(0);
  });

  it("keeps to the first payment details rows", () => {
    const heading = headingOf(
      InvoicePdfPaymentDetails({
        invoice: {
          ...invoiceDefault,
          paymentDetails: {
            ...invoiceDefault.paymentDetails,
            bankName: "Monzo"
          }
        }
      })
    );

    expect(heading?.minPresenceAhead).toBeGreaterThan(0);
  });
});
