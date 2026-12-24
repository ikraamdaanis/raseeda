import type { InvoiceViewModel } from "~/types";

// What a layout's amount line says (issue #273): the figure that's owed (the
// balance once a payment is recorded, else the total) and, when the document
// prints one, its due date row. Nothing here is new to the page: each piece
// is a row the totals or the details already print.
export function getAmountDue(
  model: Pick<InvoiceViewModel, "summaryRows" | "detailRows">
) {
  const total = model.summaryRows.find(row => row.isVisible && row.isTotal);
  const due = model.detailRows.find(
    row => row.id === "dueDate" && row.value.trim().length > 0
  );

  if (!total) return null;

  return {
    label: total.label,
    value: total.value,
    due: due ? `${due.label} ${due.value}`.trim() : ""
  };
}

// The amount line as one sentence: "$6,156.00 · Due date 11 Feb 2027".
export function getAmountDueLine(
  model: Pick<InvoiceViewModel, "summaryRows" | "detailRows">
) {
  const amountDue = getAmountDue(model);

  if (!amountDue) return "";

  return [amountDue.value, amountDue.due].filter(Boolean).join(" · ");
}
