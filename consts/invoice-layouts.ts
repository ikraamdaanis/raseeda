import type { InvoiceDesign, InvoiceLayout } from "~/types";

// Each layout's design (issue #272): the one table the editor's page and the
// PDF both read, so a layout is data and neither has values of its own.
// Medium is the size these are written at; the theme scales every role
// together.
export const LAYOUTS: Record<InvoiceLayout, InvoiceDesign> = {
  classic: {
    parts: {
      header: "title-left",
      parties: "two-column",
      items: "boxed",
      totals: "right-column",
      foot: "stacked"
    },
    roles: {
      title: { align: "left", size: 36, weight: "Semibold", accent: true },
      sectionLabel: { align: "left", size: 14, weight: "Medium", accent: true },
      sectionContent: { align: "left", size: 14, weight: "Normal" },
      termsContent: { align: "left", size: 13, weight: "Normal" },
      detailLabel: { align: "left", size: 14, weight: "Medium" },
      detailValue: { align: "left", size: 14, weight: "Normal" },
      tableHeaderLeft: {
        align: "left",
        size: 13,
        weight: "Medium",
        accent: true
      },
      tableHeaderCenter: {
        align: "center",
        size: 13,
        weight: "Medium",
        accent: true
      },
      tableHeaderRight: {
        align: "right",
        size: 13,
        weight: "Medium",
        accent: true
      },
      tableRowLeft: { align: "left", size: 14, weight: "Normal" },
      tableRowCenter: { align: "center", size: 14, weight: "Normal" },
      tableRowRight: { align: "right", size: 14, weight: "Normal" },
      totalsLabel: { align: "right", size: 14, weight: "Medium" },
      totalsValue: { align: "right", size: 14, weight: "Normal" },
      grandTotalLabel: {
        align: "right",
        size: 16,
        weight: "Semibold",
        accent: true
      },
      grandTotalValue: {
        align: "right",
        size: 16,
        weight: "Semibold",
        accent: true
      }
    }
  }
};
