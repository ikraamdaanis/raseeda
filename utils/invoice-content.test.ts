import { afterEach, describe, expect, it, vi } from "vitest";
import { STORED_INVOICE_FORMATS } from "~/consts/invoice-defaults";
import {
  DOCUMENT_TYPES,
  STORED_INVOICE_THEME_FALLBACK
} from "~/schema/invoice";
import {
  createBlankDocument,
  createBlankInvoice,
  invoiceDefault
} from "~/stores/invoice-store";
import { applyDocumentType } from "~/utils/document-type";
import { isBlankInvoice, isLargeRemoval } from "~/utils/invoice-content";
import { applyLabelPreset } from "~/utils/label-preset";
import { getLocaleDefaults } from "~/utils/locale-defaults";

describe("isBlankInvoice", () => {
  it("treats a new invoice as blank whatever day it was made", () => {
    expect(isBlankInvoice(createBlankInvoice())).toBe(true);
    expect(
      isBlankInvoice({ ...createBlankInvoice(), invoiceDate: "2020-01-01" })
    ).toBe(true);
  });

  it("notices any edit", () => {
    expect(isBlankInvoice({ ...createBlankInvoice(), title: "Quote" })).toBe(
      false
    );
    expect(
      isBlankInvoice({
        ...createBlankInvoice(),
        theme: { ...invoiceDefault.theme, font: "lora" }
      })
    ).toBe(false);
  });

  it.each(DOCUMENT_TYPES)("treats a new blank %s as blank", documentType => {
    expect(
      isBlankInvoice(applyDocumentType(createBlankInvoice(), documentType))
    ).toBe(true);
  });

  it("treats a blank numbered after the library as blank", () => {
    const quote = applyDocumentType(createBlankInvoice(), "quote");

    expect(
      isBlankInvoice({ ...createBlankInvoice(), number: "INV-0007" })
    ).toBe(true);
    expect(isBlankInvoice({ ...quote, number: "Q-0001" })).toBe(true);
  });

  it("notices an edit to a document of another type", () => {
    const quote = applyDocumentType(createBlankInvoice(), "quote");

    expect(isBlankInvoice({ ...quote, title: "Estimate" })).toBe(false);
    expect(
      isBlankInvoice({
        ...quote,
        labels: { ...quote.labels, paymentDue: "Due date" }
      })
    ).toBe(false);
  });

  it("notices an invoice given another type's labels by hand", () => {
    const invoice = createBlankInvoice();

    expect(
      isBlankInvoice({
        ...invoice,
        labels: { ...invoice.labels, paymentDue: "Valid until" }
      })
    ).toBe(false);
  });

  it("still treats a blank in Geist as blank whatever its type", () => {
    const receipt = applyDocumentType(
      { ...createBlankInvoice(), theme: STORED_INVOICE_THEME_FALLBACK },
      "receipt"
    );

    expect(isBlankInvoice(receipt)).toBe(true);
  });

  describe("in an American browser", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("keeps a switch to A4, though A4 is what stored invoices default to", () => {
      vi.stubGlobal("navigator", { language: "en-US" });

      expect(isBlankInvoice(createBlankInvoice())).toBe(true);
      expect(isBlankInvoice({ ...createBlankInvoice(), paperSize: "A4" })).toBe(
        false
      );
    });
  });

  describe("in a German browser", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("treats the formats the language picked as filled in for you", () => {
      vi.stubGlobal("navigator", { language: "de-DE" });

      expect(
        isBlankInvoice(createBlankInvoice(getLocaleDefaults("de-DE")))
      ).toBe(true);
      expect(isBlankInvoice(createBlankInvoice())).toBe(true);
    });

    it("treats the labels the language picked as filled in for you", () => {
      vi.stubGlobal("navigator", { language: "de-DE" });

      expect(isBlankInvoice(createBlankDocument("quote"))).toBe(true);
      expect(
        isBlankInvoice({
          ...createBlankInvoice(),
          labels: { ...createBlankInvoice().labels, subtotal: "Netto" }
        })
      ).toBe(false);
      expect(
        isBlankInvoice(
          applyLabelPreset(createBlankInvoice(), "en"),
          getLocaleDefaults("de-DE")
        )
      ).toBe(false);
    });

    it("keeps a format someone chose", () => {
      vi.stubGlobal("navigator", { language: "de-DE" });

      expect(
        isBlankInvoice({
          ...createBlankInvoice(getLocaleDefaults("de-DE")),
          currencyPosition: "before"
        })
      ).toBe(false);
      expect(
        isBlankInvoice({ ...createBlankInvoice(), numberFormat: "space-comma" })
      ).toBe(false);
      expect(
        isBlankInvoice({
          ...createBlankInvoice(),
          currency: "$",
          currencyCode: "USD"
        })
      ).toBe(false);
      expect(
        isBlankInvoice({
          ...createBlankInvoice(),
          numberFormat: "comma-dot",
          currencyPosition: "before"
        })
      ).toBe(false);
    });

    it("reads a blank from before formats existed in the stored ones", () => {
      vi.stubGlobal("navigator", { language: "de-DE" });

      const legacyBlank = createBlankInvoice(STORED_INVOICE_FORMATS);

      expect(isBlankInvoice(legacyBlank, STORED_INVOICE_FORMATS)).toBe(true);
      expect(
        isBlankInvoice(
          { ...legacyBlank, title: "Quote" },
          STORED_INVOICE_FORMATS
        )
      ).toBe(false);
    });
  });

  it("still treats a blank from before the default font changed as blank", () => {
    expect(
      isBlankInvoice({
        ...createBlankInvoice(),
        theme: STORED_INVOICE_THEME_FALLBACK
      })
    ).toBe(true);
    expect(
      isBlankInvoice({
        ...createBlankInvoice(),
        title: "Quote",
        theme: STORED_INVOICE_THEME_FALLBACK
      })
    ).toBe(false);
  });
});

describe("isLargeRemoval", () => {
  const written = {
    ...createBlankInvoice(),
    client: {
      ...invoiceDefault.client,
      content: "Acme Ltd\n1 High Street\nLondon\nUnited Kingdom"
    },
    notes: { ...invoiceDefault.notes, content: "Thanks for your business." }
  };

  it("spots a change that throws most of the content away", () => {
    expect(
      isLargeRemoval(written, {
        ...written,
        client: { ...written.client, content: "" },
        notes: { ...written.notes, content: "" }
      })
    ).toBe(true);
  });

  it("counts the ways to pay", () => {
    const withMethods = {
      ...createBlankInvoice(),
      paymentDetails: {
        ...invoiceDefault.paymentDetails,
        methods: [
          { id: "venmo", name: "Venmo", detail: "@jane-designs-studio" },
          { id: "pix", name: "Pix", detail: "jane@example.com" }
        ]
      }
    };

    expect(
      isLargeRemoval(withMethods, {
        ...withMethods,
        paymentDetails: { ...withMethods.paymentDetails, methods: [] }
      })
    ).toBe(true);
  });

  it("ignores small edits and nearly empty invoices", () => {
    expect(
      isLargeRemoval(written, {
        ...written,
        notes: { ...written.notes, content: "" }
      })
    ).toBe(false);
    expect(isLargeRemoval(createBlankInvoice(), createBlankInvoice())).toBe(
      false
    );
  });
});
