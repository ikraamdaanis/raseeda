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

    expect(getAmountDue(model)).toEqual({
      label: total?.label,
      value: total?.value,
      due: `${due?.label} ${due?.value}`
    });
    expect(getAmountDueLine(model)).toBe(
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

    expect(getAmountDue(model)?.value).toBe(balance?.value);
    expect(getAmountDue(model)?.label).toBe(balance?.label);
  });

  it("leaves out a due date the document doesn't print", () => {
    const model = buildInvoiceViewModel({
      ...invoice,
      documentType: "credit-note"
    });

    expect(getAmountDue(model)?.due).toBe("");
    expect(getAmountDueLine(model)).toBe(getAmountDue(model)?.value);
  });
});
