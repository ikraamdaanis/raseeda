import {
  DEFAULT_INVOICE_THEME,
  DEFAULT_TABLE_SETTINGS
} from "~/schema/invoice";
import type { InvoicePreset } from "~/types";

// The named looks an invoice can take in one step (issue #272), the first of
// them the look a new invoice starts with. A preset is only a row here:
// nothing stores which one an invoice uses (utils/invoice-preset.ts reads it
// back).
export const PRESETS: InvoicePreset[] = [
  {
    id: "classic",
    name: "Classic",
    theme: DEFAULT_INVOICE_THEME,
    table: {
      backgroundColor: DEFAULT_TABLE_SETTINGS.backgroundColor,
      borderColor: DEFAULT_TABLE_SETTINGS.borderColor
    }
  },
  {
    id: "ledger",
    name: "Ledger",
    theme: {
      layout: "ledger",
      font: "inter",
      fontWeight: "Normal",
      size: "medium",
      accent: "#111111",
      textColor: "#111111"
    },
    table: { backgroundColor: "#ffffff", borderColor: "#e6e6e6" }
  },
  {
    id: "columns",
    name: "Columns",
    theme: {
      layout: "columns",
      font: "geist",
      fontWeight: "Normal",
      size: "medium",
      accent: "#16181d",
      textColor: "#16181d"
    },
    table: { backgroundColor: "#ffffff", borderColor: "#e4e5e8" }
  }
];
