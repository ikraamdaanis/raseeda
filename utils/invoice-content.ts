import { isEqual, omit, pick } from "lodash-es";
import { STORED_INVOICE_FORMATS } from "~/consts/invoice-defaults";
import { STORED_INVOICE_THEME_FALLBACK } from "~/schema/invoice";
import { invoiceDefault } from "~/stores/invoice-store";
import type { BlankDefaults, Invoice } from "~/types";
import { applyDocumentType } from "~/utils/document-type";
import { applyLabelPreset } from "~/utils/label-preset";
import { getBrowserLanguage, getLocaleDefaults } from "~/utils/locale-defaults";

// The invoice with what's filled in for you (its dates, its number, the line
// items' ids and the formats a new blank took) left out, so two blanks made on
// different days, or numbered after different libraries (`numberNewDocument`),
// compare equal. An invoice with nothing but a number typed in counts as
// blank too: there's nothing else to keep. Formats someone chose aren't left
// out, so changing only the number format still counts as an edit.
function withoutAutoFilledValues(
  invoice: Invoice,
  blankDefaults: BlankDefaults
) {
  const formatKeys = Object.keys(STORED_INVOICE_FORMATS);
  const formats = pick(invoice, formatKeys);
  // Only the blank's own: an invoice set to the stored defaults by hand (an
  // American picking A4) was changed on purpose.
  const isAutoFilled = isEqual(formats, pick(blankDefaults, formatKeys));

  return {
    ...omit(invoice, formatKeys),
    formats: isAutoFilled ? "the blank's" : formats,
    invoiceDate: "",
    dueDate: "",
    number: "",
    items: invoice.items.map(item => ({ ...item, id: "" }))
  };
}

// The blank a new invoice started as before Schibsted Grotesk was the default:
// the same, drawn in Geist.
const GEIST_BLANK: Invoice = {
  ...invoiceDefault,
  theme: STORED_INVOICE_THEME_FALLBACK
};

// Whether an invoice is still the blank a new one starts as, now or before
// the default font changed, so blanks saved then are still cleared up. Today's
// date is filled in for you, so it doesn't count as an edit. A new blank takes
// the browser's formats; one from before they existed (a pre-autosave draft)
// read as the stored ones, so it's compared in those. A quote or a receipt is
// compared with a blank of its own type, so its own title and labels don't
// count as an edit either, and in the language a new blank's labels take, so
// a German blank's German labels don't.
export function isBlankInvoice(
  invoice: Invoice,
  blankDefaults: BlankDefaults = getLocaleDefaults(getBrowserLanguage())
): boolean {
  const { language = "en", ...formats } = blankDefaults;
  const content = withoutAutoFilledValues(invoice, blankDefaults);

  return [invoiceDefault, GEIST_BLANK].some(blank =>
    isEqual(
      content,
      withoutAutoFilledValues(
        applyLabelPreset(
          applyDocumentType({ ...blank, ...formats }, invoice.documentType),
          language
        ),
        blankDefaults
      )
    )
  );
}

function textLength(...values: string[]) {
  return values.reduce((total, value) => total + value.trim().length, 0);
}

// Roughly how much someone has written into an invoice: the characters in its
// content (not its labels), plus a little for each line item and amount. Used
// to notice a single change that throws most of it away.
function measureInvoiceContent(invoice: Invoice): number {
  const { paymentDetails } = invoice;
  const items = invoice.items.reduce(
    (total, item) =>
      total +
      textLength(item.description, item.unit) +
      (item.quantity !== 0 ? 1 : 0) +
      (item.unitPrice !== 0 ? 4 : 0) +
      4,
    0
  );

  return (
    items +
    textLength(
      invoice.number,
      invoice.poNumber,
      invoice.servicePeriod,
      invoice.seller.content,
      invoice.client.content,
      invoice.shipping.content,
      invoice.notes.content,
      invoice.terms.content,
      invoice.latePayment.content,
      invoice.signature.caption,
      invoice.tax.note,
      paymentDetails.bankName,
      paymentDetails.accountName,
      paymentDetails.accountNumber,
      paymentDetails.routingNumber,
      paymentDetails.iban,
      paymentDetails.bic,
      paymentDetails.sortCode,
      paymentDetails.paymentLink,
      paymentDetails.terms,
      ...paymentDetails.methods.flatMap(method => [method.name, method.detail])
    )
  );
}

// Below this much content a removal isn't worth keeping a version for.
const LARGE_REMOVAL_MIN_CONTENT = 40;

// Whether a change took away most of what was written, such as clearing a long
// address or removing a full line item. Before such a change the invoice is
// kept as a version, since undo only lasts while the tab is open.
export function isLargeRemoval(previous: Invoice, next: Invoice): boolean {
  const before = measureInvoiceContent(previous);

  if (before < LARGE_REMOVAL_MIN_CONTENT) return false;

  return measureInvoiceContent(next) <= before / 2;
}
