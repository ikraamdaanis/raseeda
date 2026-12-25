import type { DocumentType, InvoiceViewModel } from "~/types";

// What a layout's amount line says (issue #273): the figure that's owed (the
// balance once a payment is recorded, else the total) and, when the document
// prints one, its due date row. A receipt is for what was paid, so its line
// says that, under its amount paid label, with the date paid (issue #288).
// The row's own label may carry the date the payment was recorded: the line
// leaves that out, so it never says two dates. Nothing here is new to the
// page: each piece is a row the totals or the details already print.
export function getAmountDue(
  model: Pick<InvoiceViewModel, "summaryRows" | "detailRows">,
  documentType: DocumentType
) {
  const rows = model.summaryRows.filter(row => row.isVisible);
  const paid =
    documentType === "receipt"
      ? rows.find(row => row.id === "amountPaid")?.figure
      : undefined;
  const total = rows.find(row => row.isTotal);
  const due = model.detailRows.find(
    row => row.id === "dueDate" && row.value.trim().length > 0
  );
  const amount = paid ?? (total && { label: total.label, value: total.value });

  if (!amount) return null;

  return { ...amount, due: due ? `${due.label} ${due.value}`.trim() : "" };
}

// The amount line as one sentence: "$6,156.00 · Due date 11 Feb 2027".
export function getAmountDueLine(
  model: Pick<InvoiceViewModel, "summaryRows" | "detailRows">,
  documentType: DocumentType
) {
  const amountDue = getAmountDue(model, documentType);

  if (!amountDue) return "";

  return [amountDue.value, amountDue.due].filter(Boolean).join(" · ");
}
