import { beforeEach, describe, expect, it, vi } from "vitest";
import { exposeAutomationApi } from "~/context/automation-api";
import { deleteAllData } from "~/db";

// Opening an invoice drives the whole editor session; these tests only need
// what createInvoice stores.
vi.mock("~/context/editor-session", () => ({
  documentActions: { openInvoice: vi.fn(async () => {}) }
}));

vi.stubGlobal("window", globalThis);

exposeAutomationApi();

// Nothing declares the API on the global, since only scripts in the page
// call it, so the test names the calls it uses.
const { raseeda } = globalThis as unknown as {
  raseeda: {
    createInvoice: (data: unknown) => Promise<string>;
    getInvoice: (id?: string) => Promise<{
      number: string;
      tax: { percentage: number | null; exempt: boolean };
      items: unknown[];
      fees: number;
      documentType: string;
      dueDate: string;
      title: string;
      labels: Record<string, string>;
      seller: { label: string; content: string };
      paymentDetails: { labels: Record<string, string>; iban: string };
      currency: string;
      currencyCode: string;
      theme: { font: string; accent: string };
      sections: Record<string, boolean>;
    }>;
    openInvoice: (id?: string) => Promise<void>;
    listInvoices: () => Promise<{ id: string; documentType: string }[]>;
  };
};

describe("automation API document types", () => {
  beforeEach(async () => {
    await deleteAllData();
  });

  it("makes an invoice when no type is given", async () => {
    const id = await raseeda.createInvoice({ number: "INV-0009" });
    const invoice = await raseeda.getInvoice(id);

    expect(invoice.documentType).toBe("invoice");
    expect(invoice.title).toBe("Invoice");
    expect(invoice.labels.paymentDue).toBe("Due date");
  });

  it("gives a type's title and labels to what's left out", async () => {
    const id = await raseeda.createInvoice({ documentType: "quote" });
    const invoice = await raseeda.getInvoice(id);

    expect(invoice.documentType).toBe("quote");
    expect(invoice.title).toBe("Quote");
    expect(invoice.labels.invoiceNumber).toBe("Quote No.");
    expect(invoice.labels.paymentDue).toBe("Valid until");
  });

  it("keeps the type's labels beside the ones given", async () => {
    const id = await raseeda.createInvoice({
      documentType: "receipt",
      title: "Payment receipt",
      labels: { total: "Paid in full" }
    });
    const invoice = await raseeda.getInvoice(id);

    expect(invoice.title).toBe("Payment receipt");
    expect(invoice.labels.total).toBe("Paid in full");
    expect(invoice.labels.invoiceNumber).toBe("Receipt No.");
    expect(invoice.labels.paymentDue).toBe("Date paid");
    expect(invoice.labels.subtotal).toBe("Subtotal");
  });

  it("treats a key given as undefined as left out", async () => {
    const id = await raseeda.createInvoice({
      documentType: "quote",
      title: undefined,
      labels: { paymentDue: undefined, total: "Sum" }
    });
    const invoice = await raseeda.getInvoice(id);

    expect(invoice.title).toBe("Quote");
    expect(invoice.labels.paymentDue).toBe("Valid until");
    expect(invoice.labels.total).toBe("Sum");
  });

  it("treats a key given as null as left out", async () => {
    const id = await raseeda.createInvoice({
      documentType: "quote",
      title: null,
      labels: { paymentDue: null }
    });
    const invoice = await raseeda.getInvoice(id);

    expect(invoice.title).toBe("Quote");
    expect(invoice.labels.paymentDue).toBe("Valid until");
  });

  it("dates the due date from the issue date given", async () => {
    const receiptId = await raseeda.createInvoice({
      documentType: "receipt",
      invoiceDate: "2026-01-05"
    });
    const invoiceId = await raseeda.createInvoice({
      invoiceDate: "2026-01-05"
    });

    expect((await raseeda.getInvoice(receiptId)).dueDate).toBe("2026-01-05");
    expect((await raseeda.getInvoice(invoiceId)).dueDate).toBe("2026-02-04");
  });

  it("lists each invoice's type", async () => {
    const id = await raseeda.createInvoice({ documentType: "credit-note" });
    const [row] = await raseeda.listInvoices();

    expect(row).toMatchObject({ id, documentType: "credit-note" });
  });
});

describe("automation API language presets", () => {
  beforeEach(async () => {
    await deleteAllData();
  });

  it("keeps the labels English when no language is given", async () => {
    const invoice = await raseeda.getInvoice(await raseeda.createInvoice({}));

    expect(invoice.title).toBe("Invoice");
    expect(invoice.seller.label).toBe("From");
  });

  it("sets every label from the language given, under what's given", async () => {
    const id = await raseeda.createInvoice({
      language: "de",
      documentType: "quote",
      labels: { total: "Summe" },
      seller: { content: "Acme GmbH" },
      paymentDetails: { iban: "DE89 3704" }
    });
    const invoice = await raseeda.getInvoice(id);

    expect(invoice.title).toBe("Angebot");
    expect(invoice.labels.paymentDue).toBe("Gültig bis");
    expect(invoice.labels.total).toBe("Summe");
    expect(invoice.seller).toMatchObject({
      label: "Von",
      content: "Acme GmbH"
    });
    expect(invoice.paymentDetails.iban).toBe("DE89 3704");
    expect(invoice.paymentDetails.labels.accountName).toBe("Kontoinhaber");
  });

  it("reads a language it has no preset for as English", async () => {
    const id = await raseeda.createInvoice({ language: "sv" });

    expect((await raseeda.getInvoice(id)).title).toBe("Invoice");
  });
});

describe("automation API currency", () => {
  beforeEach(async () => {
    await deleteAllData();
  });

  it("reads the code from a currency given without one", async () => {
    const id = await raseeda.createInvoice({ currency: "€" });

    expect((await raseeda.getInvoice(id)).currencyCode).toBe("EUR");
  });

  it("keeps a code given with the currency", async () => {
    const id = await raseeda.createInvoice({
      currency: "$",
      currencyCode: "CAD"
    });

    expect((await raseeda.getInvoice(id)).currencyCode).toBe("CAD");
  });

  it("reads the symbol from a code given without one (issue #286)", async () => {
    const id = await raseeda.createInvoice({ currencyCode: "GBP" });

    expect(await raseeda.getInvoice(id)).toMatchObject({
      currency: "£",
      currencyCode: "GBP"
    });

    const lowerCase = await raseeda.createInvoice({ currencyCode: " jpy " });

    expect((await raseeda.getInvoice(lowerCase)).currency).toBe("¥");
  });

  it("gives a code its dollar sign, or itself where it has no symbol (issue #286)", async () => {
    const dollars = await raseeda.createInvoice({ currencyCode: "AUD" });

    expect((await raseeda.getInvoice(dollars)).currency).toBe("$");

    const rupees = await raseeda.createInvoice({ currencyCode: "INR" });

    expect(await raseeda.getInvoice(rupees)).toMatchObject({
      currency: "INR",
      currencyCode: "INR"
    });
  });

  it("keeps a symbol given with the code (issue #286)", async () => {
    const id = await raseeda.createInvoice({
      currency: "₹",
      currencyCode: "INR"
    });

    expect((await raseeda.getInvoice(id)).currency).toBe("₹");
  });

  it("keeps USD when no currency is given", async () => {
    const id = await raseeda.createInvoice({});

    expect((await raseeda.getInvoice(id)).currencyCode).toBe("USD");
  });
});

describe("automation API parts given in part", () => {
  beforeEach(async () => {
    await deleteAllData();
  });

  it("keeps the rest of a new invoice's part beside what's given", async () => {
    const blankId = await raseeda.createInvoice({});
    const blank = await raseeda.getInvoice(blankId);
    const id = await raseeda.createInvoice({
      theme: { accent: "#0f766e" },
      sections: { notes: true }
    });
    const invoice = await raseeda.getInvoice(id);

    expect(invoice.theme).toEqual({ ...blank.theme, accent: "#0f766e" });
    expect(invoice.sections).toEqual({ ...blank.sections, notes: true });
  });
});

describe("automation API values of the wrong type (issue #287)", () => {
  beforeEach(async () => {
    await deleteAllData();
  });

  it("reads a number given for text as its digits", async () => {
    const id = await raseeda.createInvoice({ number: 42, title: 2026 });

    expect(await raseeda.getInvoice(id)).toMatchObject({
      number: "42",
      title: "2026"
    });
  });

  it("gives text that isn't text a new invoice's", async () => {
    const id = await raseeda.createInvoice({
      documentType: "quote",
      number: { series: "A" },
      title: true
    });

    expect(await raseeda.getInvoice(id)).toMatchObject({
      number: "QUO-0001",
      title: "Quote"
    });
  });

  it("gives a part that isn't an object a new invoice's", async () => {
    const blank = await raseeda.getInvoice(await raseeda.createInvoice({}));
    const id = await raseeda.createInvoice({
      tax: "20",
      seller: "Acme Ltd",
      theme: 7,
      items: "Design work"
    });
    const invoice = await raseeda.getInvoice(id);

    expect(invoice.tax).toEqual(blank.tax);
    expect(invoice.seller).toEqual(blank.seller);
    expect(invoice.theme).toEqual(blank.theme);
    expect(invoice.items).toHaveLength(blank.items.length);
  });

  it("reads a number given for text inside a part or a line as its digits", async () => {
    const id = await raseeda.createInvoice({
      seller: { content: 42 },
      paymentDetails: {
        iban: 123,
        labels: { iban: 7 },
        methods: [{ id: "cheque", name: "Cheque", detail: 1001 }]
      },
      labels: { total: 2026 },
      items: [{ description: 42, quantity: "2", unit: 7, unitPrice: "50" }]
    });
    const invoice = await raseeda.getInvoice(id);

    expect(invoice.seller.content).toBe("42");
    expect(invoice.paymentDetails).toMatchObject({
      iban: "123",
      labels: { iban: "7" },
      methods: [{ id: "cheque", name: "Cheque", detail: "1001" }]
    });
    expect(invoice.labels.total).toBe("2026");
    expect(invoice.items).toMatchObject([
      { description: "42", quantity: 2, unit: "7", unitPrice: 50 }
    ]);
  });

  it("gives text inside a part that isn't text a new invoice's", async () => {
    const blank = await raseeda.getInvoice(
      await raseeda.createInvoice({ language: "de" })
    );
    const id = await raseeda.createInvoice({
      language: "de",
      seller: { label: { text: "From" }, content: "Acme Ltd" },
      labels: { total: false },
      tax: { percentage: null, note: ["Reverse charge"] }
    });
    const invoice = await raseeda.getInvoice(id);

    expect(invoice.seller).toEqual({ ...blank.seller, content: "Acme Ltd" });
    expect(invoice.labels).toEqual(blank.labels);
    expect(invoice.tax).toEqual(blank.tax);
  });

  it("still reads a figure given as text", async () => {
    const id = await raseeda.createInvoice({ fees: "20" });

    expect((await raseeda.getInvoice(id)).fees).toBe(20);
  });

  it("says there's no such invoice when the id is left out or isn't one", async () => {
    await expect(raseeda.getInvoice()).rejects.toThrow(
      'No invoice with the id "undefined"'
    );
    await expect(raseeda.openInvoice()).rejects.toThrow(
      /^No invoice with the id/
    );
    await expect(raseeda.getInvoice("missing")).rejects.toThrow(
      'No invoice with the id "missing"'
    );
  });
});
