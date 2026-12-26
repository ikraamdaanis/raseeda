// Defaults the site's own pages read too. They're apart from the schema, which
// brings zod with it: a site page mustn't import that (checked in
// vite.config.ts).

// A new invoice starts in Schibsted Grotesk, the app's own face.
export const DEFAULT_INVOICE_THEME = {
  layout: "classic",
  font: "schibsted-grotesk",
  fontWeight: "Normal",
  size: "medium",
  accent: "#1a1a1a",
  textColor: "#1a1a1a"
} as const;

// What an invoice stored before these settings existed reads as, so it
// prints exactly as it did. A new blank invoice takes the browser's locale
// instead (utils/locale-defaults.ts).
export const STORED_INVOICE_FORMATS = {
  numberFormat: "comma-dot",
  currencyPosition: "before",
  paperSize: "A4"
} as const;

export const DEFAULT_COLUMN_LABELS = {
  description: "Item",
  quantity: "Quantity",
  unit: "Unit",
  unitPrice: "Unit Price",
  tax: "",
  amount: ""
} as const;

export const DEFAULT_TABLE_COLUMNS = {
  quantityAndPrice: true,
  unit: true
} as const;

export const DEFAULT_TABLE_SETTINGS = {
  columnLabels: DEFAULT_COLUMN_LABELS,
  columns: DEFAULT_TABLE_COLUMNS,
  backgroundColor: "#f9fafb",
  borderColor: "#e5e7eb"
} as const;
