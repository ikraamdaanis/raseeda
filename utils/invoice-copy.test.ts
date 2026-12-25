import { describe, expect, it } from "vitest";
import {
  createBlankDocument,
  createBlankInvoice
} from "~/stores/invoice-store";
import type { DocumentType, Invoice } from "~/types";
import { calculateInvoiceTotals } from "~/utils/calculate-invoice-totals";
import {
  describeCopy,
  describeCopyReview,
  findDateMention,
  nextInvoiceNumber,
  numberNewDocument,
  prepareInvoiceCopy,
  prepareTemplateInvoice
} from "~/utils/invoice-copy";

function invoiceWith(overrides: Partial<Invoice>): Invoice {
  return { ...createBlankInvoice(), ...overrides };
}

function quoteWith(overrides: Partial<Invoice>): Invoice {
  return { ...createBlankDocument("quote"), ...overrides };
}

// A library entry: a document's number and type, made `daysAgo` before
// 2 November 2026.
function stored(number: string, documentType: DocumentType, daysAgo = 0) {
  return {
    number,
    documentType,
    createdAt: new Date(2026, 10, 2 - daysAgo)
  };
}

describe("nextInvoiceNumber", () => {
  it("follows the highest number in the series, keeping its padding", () => {
    expect(nextInvoiceNumber("FRL-0012", ["FRL-0014", "FRL-0009"])).toBe(
      "FRL-0015"
    );
  });

  it("ignores other series", () => {
    expect(nextInvoiceNumber("FRL-0014", ["INV-0100", "FRL-0014/A"])).toBe(
      "FRL-0015"
    );
  });

  it("matches the series regardless of case", () => {
    expect(nextInvoiceNumber("frl-0003", ["FRL-0007"])).toBe("frl-0008");
  });

  it("grows past its padding", () => {
    expect(nextInvoiceNumber("A-99", [])).toBe("A-100");
  });

  it("keeps a suffix", () => {
    expect(nextInvoiceNumber("2026-014/UK", ["2026-015/UK"])).toBe(
      "2026-016/UK"
    );
  });

  it("moves on a run of digits too long for a Number", () => {
    expect(
      nextInvoiceNumber("ORD-12345678901234567890", [
        "ORD-12345678901234567891"
      ])
    ).toBe("ORD-12345678901234567892");
  });

  it("leaves a number with no digits alone", () => {
    expect(nextInvoiceNumber("Draft", ["Draft"])).toBe("Draft");
  });

  it("counts on the number before a year it ends in (issue #280)", () => {
    expect(nextInvoiceNumber("12/2026", [])).toBe("13/2026");
    expect(nextInvoiceNumber("FV/12/2026", ["FV/14/2026"])).toBe("FV/15/2026");
    expect(nextInvoiceNumber("INV-012-2026", [])).toBe("INV-013-2026");
    expect(nextInvoiceNumber("9.1999", [])).toBe("10.1999");
    expect(nextInvoiceNumber("7/2026/UK", ["8/2026/UK"])).toBe("9/2026/UK");
  });

  it("counts on the number before a month and a year (issue #280)", () => {
    expect(nextInvoiceNumber("12/03/2026", [])).toBe("13/03/2026");
    expect(nextInvoiceNumber("FV 4/11/2026", ["FV 6/11/2026"])).toBe(
      "FV 7/11/2026"
    );
  });

  it("keeps another year's numbers out of the series (issue #280)", () => {
    expect(nextInvoiceNumber("3/2026", ["40/2025", "4/2026"])).toBe("5/2026");
  });

  it("counts on a counter that reads as a year after a year (issue #280)", () => {
    expect(nextInvoiceNumber("2026-1999", [])).toBe("2026-2000");
    expect(nextInvoiceNumber("RE-2026-1999", [])).toBe("RE-2026-2000");
    expect(nextInvoiceNumber("INV-2026-2000", [])).toBe("INV-2026-2001");
    expect(nextInvoiceNumber("2025/2026", [])).toBe("2025/2027");
    expect(nextInvoiceNumber("2026-2026", [])).toBe("2026-2027");
    expect(nextInvoiceNumber("INV-2026-1899", ["INV-2026-2098"])).toBe(
      "INV-2026-2099"
    );
  });

  it("still counts on a last run that isn't a year, or is the only run", () => {
    expect(nextInvoiceNumber("RE-2026-012", [])).toBe("RE-2026-013");
    expect(nextInvoiceNumber("2024/007", [])).toBe("2024/008");
    expect(nextInvoiceNumber("2026-012", [])).toBe("2026-013");
    expect(nextInvoiceNumber("INV-2026", [])).toBe("INV-2027");
    expect(nextInvoiceNumber("2026", [])).toBe("2027");
    expect(nextInvoiceNumber("A12B2026", [])).toBe("A12B2027");
    expect(nextInvoiceNumber("12/3026", [])).toBe("12/3027");
    expect(nextInvoiceNumber("5/13/2026", [])).toBe("5/14/2026");
  });
});

describe("numberNewDocument", () => {
  it("keeps the sample number in an empty library", () => {
    const invoice = numberNewDocument({
      invoice: createBlankInvoice(),
      isFromTemplate: false,
      library: []
    });

    expect(invoice.number).toBe("INV-0001");
  });

  it("numbers a blank after the newest document of its type", () => {
    const invoice = numberNewDocument({
      invoice: createBlankInvoice(),
      isFromTemplate: false,
      library: [
        stored("INV-0001", "invoice", 3),
        stored("INV-0002", "invoice", 1),
        stored("QUO-0009", "quote")
      ]
    });

    expect(invoice.number).toBe("INV-0003");
  });

  it("follows the series someone switched to", () => {
    const quote = numberNewDocument({
      invoice: createBlankDocument("quote"),
      isFromTemplate: false,
      library: [stored("INV-0004", "invoice"), stored("Q-2026-07", "quote")]
    });

    expect(quote.number).toBe("Q-2026-08");
  });

  it("keeps a template's own number until it's taken, then moves it on", () => {
    const template = invoiceWith({ number: "ACME-010" });

    expect(
      numberNewDocument({
        invoice: template,
        isFromTemplate: true,
        library: [stored("INV-0004", "invoice")]
      }).number
    ).toBe("ACME-010");
    expect(
      numberNewDocument({
        invoice: template,
        isFromTemplate: true,
        library: [stored("ACME-010", "invoice"), stored("ACME-012", "invoice")]
      }).number
    ).toBe("ACME-013");
  });

  it("numbers a taken template number with no digits in its type's series", () => {
    expect(
      numberNewDocument({
        invoice: invoiceWith({ number: "ACME" }),
        isFromTemplate: true,
        library: [stored("ACME", "invoice")]
      }).number
    ).toBe("INV-0001");
  });
});

describe("prepareTemplateInvoice", () => {
  const today = new Date(2026, 10, 2);

  it("dates it today and keeps the days until it's due", () => {
    const invoice = prepareTemplateInvoice(
      invoiceWith({ invoiceDate: "2026-01-10", dueDate: "2026-02-09" }),
      today
    );

    expect(invoice.invoiceDate).toBe("2026-11-02");
    expect(invoice.dueDate).toBe("2026-12-02");
  });

  it("restarts a due date that would be past when the issue date can't be read (issue #302)", () => {
    for (const invoiceDate of ["", "January 2026"]) {
      const invoice = prepareTemplateInvoice(
        invoiceWith({ invoiceDate, dueDate: "2026-02-28" }),
        today
      );

      expect(invoice.invoiceDate).toBe("2026-11-02");
      expect(invoice.dueDate).toBe("2026-12-02");
    }
  });

  it("keeps a due date in words, or one still to come (issue #302)", () => {
    for (const dueDate of ["On receipt", "", "2026-11-02", "2027-01-31"]) {
      expect(
        prepareTemplateInvoice(invoiceWith({ invoiceDate: "", dueDate }), today)
          .dueDate
      ).toBe(dueDate);
    }
  });

  it("starts with nothing paid", () => {
    const invoice = prepareTemplateInvoice(
      invoiceWith({ amountPaid: 120, paidDate: "2026-01-12" }),
      today
    );

    expect(invoice.amountPaid).toBe(0);
    expect(invoice.paidDate).toBe("");
  });

  it("keeps the number, the service period and the date of supply", () => {
    const invoice = prepareTemplateInvoice(
      invoiceWith({
        number: "RET-0007",
        servicePeriod: "January 2026",
        supplyDate: "2026-01-09"
      }),
      today
    );

    expect(invoice).toMatchObject({
      number: "RET-0007",
      servicePeriod: "January 2026",
      supplyDate: "2026-01-09"
    });
  });

  it("dates a receipt's date paid today", () => {
    const receipt = prepareTemplateInvoice(
      {
        ...createBlankDocument("receipt"),
        invoiceDate: "2026-01-10",
        dueDate: "2026-01-10"
      },
      today
    );

    expect(receipt.dueDate).toBe("2026-11-02");
  });
});

describe("prepareInvoiceCopy", () => {
  it("keeps the signature and its caption, in any type", () => {
    const signature = { image: "signature-id", caption: "Jane Doe" };
    const invoice = invoiceWith({
      sections: { ...createBlankInvoice().sections, signature: true },
      signature
    });

    for (const documentType of ["invoice", "receipt"] as const) {
      const copy = prepareInvoiceCopy({
        invoice,
        documentType,
        library: [],
        today: new Date(2026, 10, 2)
      });

      expect(copy.signature).toEqual(signature);
      expect(copy.sections.signature).toBe(true);
    }
  });

  it("numbers, dates and clears the payment of the copy", () => {
    const copy = prepareInvoiceCopy({
      invoice: invoiceWith({
        number: "FRL-0014",
        invoiceDate: "2026-10-01",
        dueDate: "2026-10-31",
        amountPaid: 500
      }),
      documentType: "invoice",
      library: [stored("FRL-0014", "invoice")],
      today: new Date(2026, 10, 2)
    });

    expect(copy.number).toBe("FRL-0015");
    expect(copy.invoiceDate).toBe("2026-11-02");
    expect(copy.dueDate).toBe("2026-12-02");
    expect(copy.amountPaid).toBe(0);
  });

  it("keeps a due date it can't read", () => {
    const copy = prepareInvoiceCopy({
      invoice: invoiceWith({ invoiceDate: "2026-10-01", dueDate: "" }),
      documentType: "invoice",
      library: [],
      today: new Date(2026, 10, 2)
    });

    expect(copy.dueDate).toBe("");
  });

  it("restarts a due date that would be past when the issue date can't be read (issue #302)", () => {
    const copy = prepareInvoiceCopy({
      invoice: invoiceWith({ invoiceDate: "", dueDate: "2026-02-28" }),
      documentType: "invoice",
      library: [],
      today: new Date(2026, 10, 2)
    });

    expect(copy.dueDate).toBe("2026-12-02");
    expect(
      prepareInvoiceCopy({
        invoice: invoiceWith({ invoiceDate: "", dueDate: "On receipt" }),
        documentType: "invoice",
        library: [],
        today: new Date(2026, 10, 2)
      }).dueDate
    ).toBe("On receipt");
  });

  it("makes a quote into an invoice with the same content and invoice labels", () => {
    const quote = quoteWith({
      number: "QUO-0007",
      client: { ...createBlankDocument("quote").client, content: "Acme Ltd" },
      items: [
        {
          id: "line",
          description: "Website",
          quantity: 2,
          unit: "",
          unitPrice: 450
        }
      ]
    });
    const copy = prepareInvoiceCopy({
      invoice: quote,
      documentType: "invoice",
      library: [stored("QUO-0007", "quote")],
      today: new Date(2026, 10, 2)
    });

    expect(copy).toMatchObject({
      documentType: "invoice",
      title: "Invoice",
      client: quote.client,
      items: quote.items
    });
    expect(calculateInvoiceTotals(copy).total).toBe(900);
    expect(calculateInvoiceTotals(copy)).toEqual(calculateInvoiceTotals(quote));
    expect(copy.labels).toMatchObject({
      invoiceNumber: "Invoice No.",
      paymentDue: "Due date",
      total: "Total"
    });
  });

  it("keeps a renamed title and label on a copy of another type", () => {
    const quote = quoteWith({
      title: "Estimate",
      labels: { ...createBlankDocument("quote").labels, paymentDue: "Expires" }
    });
    const copy = prepareInvoiceCopy({
      invoice: quote,
      documentType: "invoice",
      library: [],
      today: new Date(2026, 10, 2)
    });

    expect(copy.title).toBe("Estimate");
    expect(copy.labels.paymentDue).toBe("Expires");
    expect(copy.labels.invoiceNumber).toBe("Invoice No.");
  });

  it("numbers a copy of another type after the newest document of that type", () => {
    const copy = prepareInvoiceCopy({
      invoice: quoteWith({ number: "QUO-0007" }),
      documentType: "invoice",
      library: [
        stored("QUO-0007", "quote"),
        stored("OLD-0099", "invoice", 300),
        stored("FRL-0013", "invoice", 20),
        stored("FRL-0014", "invoice", 5)
      ],
      today: new Date(2026, 10, 2)
    });

    expect(copy.number).toBe("FRL-0015");
  });

  it("skips numbers another type already took in a shared series", () => {
    const copy = prepareInvoiceCopy({
      invoice: quoteWith({ number: "2026-015" }),
      documentType: "invoice",
      library: [stored("2026-014", "invoice", 3), stored("2026-015", "quote")],
      today: new Date(2026, 10, 2)
    });

    expect(copy.number).toBe("2026-016");
  });

  it("starts the type's sample series when there's none of that type yet", () => {
    const copy = prepareInvoiceCopy({
      invoice: quoteWith({ number: "QUO-0007" }),
      documentType: "invoice",
      library: [stored("QUO-0007", "quote")],
      today: new Date(2026, 10, 2)
    });

    expect(copy.number).toBe("INV-0001");
  });

  it("moves the sample number on when it's already taken", () => {
    const copy = prepareInvoiceCopy({
      invoice: quoteWith({ number: "QUO-0007" }),
      documentType: "invoice",
      library: [stored("QUO-0007", "quote"), stored("inv-0001", "receipt")],
      today: new Date(2026, 10, 2)
    });

    expect(copy.number).toBe("INV-0002");
  });

  it("keeps the due date's span between types whose due date means the same", () => {
    const copy = prepareInvoiceCopy({
      invoice: {
        ...createBlankDocument("proforma-invoice"),
        invoiceDate: "2026-10-01",
        dueDate: "2026-10-15"
      },
      documentType: "invoice",
      library: [],
      today: new Date(2026, 10, 2)
    });

    expect(copy.dueDate).toBe("2026-11-16");
  });

  it("starts the due date as the new type's when it means something else", () => {
    const quote = quoteWith({
      invoiceDate: "2026-10-01",
      dueDate: "2026-10-15"
    });
    const today = new Date(2026, 10, 2);

    expect(
      prepareInvoiceCopy({
        invoice: quote,
        documentType: "receipt",
        library: [],
        today
      }).dueDate
    ).toBe("2026-11-02");
    expect(
      prepareInvoiceCopy({
        invoice: quote,
        documentType: "invoice",
        library: [],
        today
      }).dueDate
    ).toBe("2026-12-02");
  });

  it("names the invoice a credit note made from it refers to by number and date", () => {
    const copy = prepareInvoiceCopy({
      invoice: invoiceWith({
        number: " INV-0042 ",
        invoiceDate: "2026-10-03",
        dateFormat: "d MMM yyyy"
      }),
      documentType: "credit-note",
      library: [],
      today: new Date(2026, 10, 2)
    });

    expect(copy.refersTo).toBe("INV-0042, 3 Oct 2026");
    expect(copy.labels.total).toBe("Total credit");
  });

  it("names the invoice by number alone when it has no date, and not at all without a number", () => {
    const today = new Date(2026, 10, 2);

    expect(
      prepareInvoiceCopy({
        invoice: invoiceWith({ number: "INV-0042", invoiceDate: "" }),
        documentType: "credit-note",
        library: [],
        today
      }).refersTo
    ).toBe("INV-0042");
    expect(
      prepareInvoiceCopy({
        invoice: invoiceWith({ number: " ", invoiceDate: "2026-10-03" }),
        documentType: "credit-note",
        library: [],
        today
      }).refersTo
    ).toBe("");
  });

  it("names no invoice on a credit note made from a quote", () => {
    const copy = prepareInvoiceCopy({
      invoice: quoteWith({ number: "QUO-0007", refersTo: "INV-0040" }),
      documentType: "credit-note",
      library: [],
      today: new Date(2026, 10, 2)
    });

    expect(copy.refersTo).toBe("");
  });

  it("keeps what a credit note refers to on a copy of it", () => {
    const copy = prepareInvoiceCopy({
      invoice: {
        ...createBlankDocument("credit-note"),
        number: "CN-0003",
        refersTo: "INV-0040"
      },
      documentType: "credit-note",
      library: [],
      today: new Date(2026, 10, 2)
    });

    expect(copy.refersTo).toBe("INV-0040");
  });

  it("names the invoice it's made from over a hidden one an earlier credit note left", () => {
    const copy = prepareInvoiceCopy({
      invoice: invoiceWith({
        number: "INV-0010",
        invoiceDate: "2026-10-03",
        dateFormat: "d MMM yyyy",
        refersTo: "INV-0003, 1 Oct 2026"
      }),
      documentType: "credit-note",
      library: [],
      today: new Date(2026, 10, 2)
    });

    expect(copy.refersTo).toBe("INV-0010, 3 Oct 2026");
  });

  it("clears a hidden Paid by when a receipt is made from another type", () => {
    const copy = prepareInvoiceCopy({
      invoice: invoiceWith({ paidBy: "Card" }),
      documentType: "receipt",
      library: [],
      today: new Date(2026, 10, 2)
    });

    expect(copy.paidBy).toBe("");
  });

  it("restarts the due date from a credit note, which has no due date row", () => {
    const copy = prepareInvoiceCopy({
      invoice: {
        ...createBlankDocument("credit-note"),
        invoiceDate: "2026-10-01",
        dueDate: ""
      },
      documentType: "invoice",
      library: [],
      today: new Date(2026, 10, 2)
    });

    expect(copy.dueDate).toBe("2026-12-02");
  });

  it("keeps a credit note's due date span on a copy of the same type", () => {
    const copy = prepareInvoiceCopy({
      invoice: {
        ...createBlankDocument("credit-note"),
        invoiceDate: "2026-10-01",
        dueDate: "2026-10-15"
      },
      documentType: "credit-note",
      library: [],
      today: new Date(2026, 10, 8)
    });

    expect(copy.dueDate).toBe("2026-11-22");
  });

  it("prefers the type's own series over the original's when both hold that type", () => {
    const copy = prepareInvoiceCopy({
      invoice: quoteWith({ number: "QUO-0006" }),
      documentType: "invoice",
      library: [
        stored("QUO-0006", "quote", 1),
        stored("INV-0010", "invoice", 9),
        stored("QUO-0007", "invoice")
      ],
      today: new Date(2026, 10, 2)
    });

    expect(copy.number).toBe("INV-0011");
  });

  it("passes over a number left in another type's sample series", () => {
    const copy = prepareInvoiceCopy({
      invoice: quoteWith({ number: "QUO-0005" }),
      documentType: "invoice",
      library: [
        stored("QUO-0005", "quote", 1),
        stored("INV-0009", "invoice", 40),
        stored("PRO-0003", "invoice", 30)
      ],
      today: new Date(2026, 10, 2)
    });

    expect(copy.number).toBe("INV-0010");
  });

  it("starts the sample series rather than repeat a number with no digits", () => {
    const copy = prepareInvoiceCopy({
      invoice: quoteWith({ number: "QUO-0007" }),
      documentType: "invoice",
      library: [stored("QUO-0007", "quote"), stored("ACME", "invoice")],
      today: new Date(2026, 10, 2)
    });

    expect(copy.number).toBe("INV-0001");
  });

  it("starts the type's series for a same-type copy of a number with no digits", () => {
    const copy = prepareInvoiceCopy({
      invoice: invoiceWith({ number: "ACME" }),
      documentType: "invoice",
      library: [stored("ACME", "invoice"), stored("INV-0004", "invoice")],
      today: new Date(2026, 10, 2)
    });

    expect(copy.number).toBe("INV-0005");
  });

  it("doesn't change the document it copies", () => {
    const quote = quoteWith({ number: "QUO-0007" });
    const before = structuredClone(quote);

    prepareInvoiceCopy({
      invoice: quote,
      documentType: "invoice",
      library: [],
      today: new Date(2026, 10, 2)
    });

    expect(quote).toEqual(before);
  });
});

describe("describeCopy", () => {
  it("says the copy is dated today when nothing needs checking", () => {
    expect(describeCopy({ original: "FRL-0014", copy: invoiceWith({}) })).toBe(
      "Copied from FRL-0014 and dated today."
    );
  });

  it("names the type a copy of another type was made as", () => {
    expect(
      describeCopy({
        original: "QUO-0007",
        copy: invoiceWith({}),
        originalType: "quote"
      })
    ).toBe("Copied from QUO-0007 as an invoice and dated today.");
    expect(
      describeCopy({
        original: "INV-0042",
        copy: createBlankDocument("credit-note"),
        originalType: "invoice"
      })
    ).toBe("Copied from INV-0042 as a credit note and dated today.");
  });

  it("says what to check", () => {
    expect(
      describeCopy({
        original: "QUO-0007",
        copy: invoiceWith({
          servicePeriod: "October 2026",
          sections: { ...createBlankInvoice().sections, servicePeriod: true }
        }),
        originalType: "quote"
      })
    ).toBe("Copied from QUO-0007 as an invoice. Check the service period.");
  });
});

describe("findDateMention", () => {
  it.each([
    ["Retainer, October 2026", "October 2026"],
    ["Support for Sept 2026", "Sept 2026"],
    ["Work done 3 March", "3 March"],
    ["Hosting Q4 2026", "Q4 2026"],
    ["Delivered 2026-10-01", "2026-10-01"],
    ["Visit on 01/10/2026", "01/10/2026"],
    ["Delivered 1 May 2026", "1 May 2026"],
    ["Due March 3, 2027", "March 3"]
  ])("finds the date in %j", (text, mention) => {
    expect(findDateMention(text)).toBe(mention);
  });

  it.each([
    "Design work",
    "May include travel",
    "Version 2.1",
    "Phase 2 may change",
    "Item 3 may vary",
    "Prices may 10% rise",
    "Jan 5 hours of support"
  ])("finds nothing in %j", text => {
    expect(findDateMention(text)).toBeNull();
  });
});

describe("describeCopyReview", () => {
  const base = createBlankInvoice();

  it("names the service period and the line items that mention a month", () => {
    const invoice = invoiceWith({
      servicePeriod: "1 October 2026 – 31 October 2026",
      items: [
        { ...base.items[0], description: "Retainer, October 2026" },
        { ...base.items[0], id: "b", description: "Hosting October 2026" },
        { ...base.items[0], id: "c", description: "Setup" }
      ]
    });

    expect(describeCopyReview(invoice)).toBe(
      "the service period and 2 line items that mention October 2026"
    );
  });

  it("says a date when the mentions differ", () => {
    const invoice = invoiceWith({
      servicePeriod: "",
      items: [
        { ...base.items[0], description: "Retainer, October 2026" },
        { ...base.items[0], id: "b", description: "Hosting Q3 2026" }
      ]
    });

    expect(describeCopyReview(invoice)).toBe(
      "2 line items that mention a date"
    );
  });

  it("is null when nothing mentions a date", () => {
    const invoice = invoiceWith({
      servicePeriod: "",
      items: [{ ...base.items[0], description: "Design work" }]
    });

    expect(describeCopyReview(invoice)).toBeNull();
  });
});
