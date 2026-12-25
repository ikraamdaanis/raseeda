import { describe, expect, it } from "vitest";
import { invoiceDefault } from "~/stores/invoice-store";
import { getAmountDue, getAmountDueLine } from "~/utils/amount-due";
import { buildInvoiceViewModel } from "~/utils/build-invoice-view-model";

const invoice = {
  ...invoiceDefault,
  items: [
    {
      ...invoiceDefault.items[0],
      quantity: 2,
      unitPrice: 50
    }
  ],
  dueDate: "2027-01-23"
};

describe("the amount line", () => {
  it("says the total and the due date row", () => {
    const model = buildInvoiceViewModel(invoice);
    const total = model.summaryRows.find(row => row.id === "total");
    const due = model.detailRows.find(row => row.id === "dueDate");

    expect(getAmountDue(model, "invoice")).toEqual({
      label: total?.label,
      value: total?.value,
      due: `${due?.label} ${due?.value}`
    });
    expect(getAmountDueLine(model, "invoice")).toBe(
      `${total?.value} · ${due?.label} ${due?.value}`
    );
  });

  it("says the balance once a payment is recorded", () => {
    const model = buildInvoiceViewModel({
      ...invoice,
      sections: { ...invoice.sections, amountPaid: true },
      amountPaid: 40
    });
    const balance = model.summaryRows.find(row => row.id === "balanceDue");

    expect(getAmountDue(model, "invoice")?.value).toBe(balance?.value);
    expect(getAmountDue(model, "invoice")?.label).toBe(balance?.label);
  });

  it("leaves an invoice paid in full on its balance", () => {
    const model = buildInvoiceViewModel({
      ...invoice,
      sections: { ...invoice.sections, amountPaid: true },
      amountPaid: 100
    });

    expect(getAmountDue(model, "invoice")).toMatchObject({
      label: "Balance due",
      value: "$0.00 USD"
    });
  });

  it("leaves out a due date the document doesn't print", () => {
    const model = buildInvoiceViewModel({
      ...invoice,
      documentType: "credit-note"
    });

    expect(getAmountDue(model, "credit-note")?.due).toBe("");
    expect(getAmountDueLine(model, "credit-note")).toBe(
      getAmountDue(model, "credit-note")?.value
    );
  });
});

// A receipt is for what was paid, so that leads, not the nothing still owed
// (issue #288).
describe("a receipt's amount line", () => {
  const receipt = {
    ...invoice,
    documentType: "receipt" as const,
    labels: { ...invoice.labels, paymentDue: "Date paid" },
    dueDate: "2026-12-25"
  };

  it("says what was paid and the date paid", () => {
    const model = buildInvoiceViewModel(receipt);

    expect(getAmountDue(model, "receipt")).toEqual({
      label: "Amount paid",
      value: "$100.00 USD",
      due: "Date paid 25 Dec 2026"
    });
    expect(getAmountDueLine(model, "receipt")).toBe(
      "$100.00 USD · Date paid 25 Dec 2026"
    );
  });

  // The row prints "Amount paid (20 Dec 2026)"; beside "Date paid 25 Dec
  // 2026" that would be two dates.
  it("says a part payment under the plain label, with one date", () => {
    const model = buildInvoiceViewModel({
      ...receipt,
      amountPaid: 40,
      paidDate: "2026-12-20"
    });
    const paid = model.summaryRows.find(row => row.id === "amountPaid");

    expect(paid?.label).toBe("Amount paid (20 Dec 2026)");
    expect(getAmountDue(model, "receipt")).toEqual({
      label: "Amount paid",
      value: "$40.00 USD",
      due: "Date paid 25 Dec 2026"
    });
    expect(getAmountDueLine(model, "receipt")).toBe(
      "$40.00 USD · Date paid 25 Dec 2026"
    );
  });

  it("says it in both currencies beside a second one", () => {
    const model = buildInvoiceViewModel({
      ...receipt,
      sections: { ...receipt.sections, currencyConversion: true },
      currencyConversion: {
        ...receipt.currencyConversion,
        currency: "€",
        currencyCode: "EUR",
        rate: 0.5
      }
    });

    expect(getAmountDue(model, "receipt")?.value).toBe("$100.00 / €50.00");
  });

  it("falls back to the total when nothing was paid", () => {
    const model = buildInvoiceViewModel({ ...receipt, items: [] });

    expect(getAmountDue(model, "receipt")?.label).toBe("Total");
  });
});
