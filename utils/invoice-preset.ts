import { isEqual } from "lodash-es";
import { PRESETS } from "~/consts/invoice-presets";
import type { Invoice, InvoicePreset } from "~/types";

// The parts of an invoice that hold its look.
type StyledInvoice = Pick<Invoice, "theme" | "tableSettings">;

/**
 * The invoice with a preset's look (issue #272): its layout, font, size,
 * weight and colours, and the table's colours. What the invoice says, the
 * table's labels and columns included, is left alone.
 */
export function applyPreset<T extends StyledInvoice>(
  invoice: T,
  preset: InvoicePreset
): T {
  return {
    ...invoice,
    theme: { ...preset.theme },
    tableSettings: { ...invoice.tableSettings, ...preset.table }
  };
}

/**
 * The preset an invoice's look is, or null once any of it has been changed
 * ("Custom"). Nothing stores the preset, so this is how the editor reads it
 * back, as it does the labels' language.
 */
export function findPreset(invoice: StyledInvoice): InvoicePreset | null {
  return (
    PRESETS.find(preset => isEqual(applyPreset(invoice, preset), invoice)) ??
    null
  );
}
