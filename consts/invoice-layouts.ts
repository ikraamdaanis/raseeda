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
      },
      amountDue: { align: "left", size: 24, weight: "Semibold" },
      amountDueLabel: { align: "left", size: 12, weight: "Normal", muted: true }
    }
  },
  // A small title over the number and dates, the two parties side by side, a
  // table with hairlines and no box (issue #273).
  ledger: {
    parts: {
      header: "title-details",
      parties: "side-by-side",
      items: "ruled",
      totals: "right-column",
      foot: "two-column"
    },
    roles: {
      title: { align: "left", size: 28, weight: "Semibold", accent: true },
      sectionLabel: { align: "left", size: 14, weight: "Semibold" },
      sectionContent: { align: "left", size: 14, weight: "Normal" },
      termsContent: { align: "left", size: 13, weight: "Normal" },
      detailLabel: { align: "left", size: 14, weight: "Medium" },
      detailValue: { align: "left", size: 14, weight: "Normal" },
      tableHeaderLeft: {
        align: "left",
        size: 12,
        weight: "Normal",
        muted: true
      },
      tableHeaderCenter: {
        align: "center",
        size: 12,
        weight: "Normal",
        muted: true
      },
      tableHeaderRight: {
        align: "right",
        size: 12,
        weight: "Normal",
        muted: true
      },
      tableRowLeft: { align: "left", size: 14, weight: "Normal" },
      tableRowCenter: { align: "center", size: 14, weight: "Normal" },
      tableRowRight: { align: "right", size: 14, weight: "Normal" },
      totalsLabel: { align: "right", size: 14, weight: "Normal" },
      totalsValue: { align: "right", size: 14, weight: "Normal" },
      grandTotalLabel: { align: "right", size: 14, weight: "Semibold" },
      grandTotalValue: { align: "right", size: 14, weight: "Semibold" },
      amountDue: { align: "left", size: 24, weight: "Semibold" },
      amountDueLabel: { align: "left", size: 12, weight: "Normal", muted: true }
    }
  },
  // The logo on the left and the title on the right, then the two parties and
  // the details in three columns under small capitals (issue #273).
  columns: {
    parts: {
      header: "logo-left",
      parties: "three-column",
      items: "ruled",
      totals: "right-column",
      foot: "two-column"
    },
    roles: {
      title: { align: "right", size: 20, weight: "Semibold", accent: true },
      sectionLabel: {
        align: "left",
        size: 11,
        weight: "Normal",
        muted: true,
        caps: true
      },
      sectionContent: { align: "left", size: 14, weight: "Normal" },
      termsContent: { align: "left", size: 13, weight: "Normal" },
      detailLabel: {
        align: "right",
        size: 11,
        weight: "Normal",
        muted: true,
        caps: true
      },
      detailValue: { align: "right", size: 14, weight: "Normal" },
      tableHeaderLeft: {
        align: "left",
        size: 12,
        weight: "Normal",
        muted: true
      },
      tableHeaderCenter: {
        align: "center",
        size: 12,
        weight: "Normal",
        muted: true
      },
      tableHeaderRight: {
        align: "right",
        size: 12,
        weight: "Normal",
        muted: true
      },
      tableRowLeft: { align: "left", size: 14, weight: "Medium" },
      tableRowCenter: { align: "center", size: 14, weight: "Normal" },
      tableRowRight: { align: "right", size: 14, weight: "Normal" },
      totalsLabel: { align: "right", size: 14, weight: "Normal" },
      totalsValue: { align: "right", size: 14, weight: "Normal" },
      grandTotalLabel: { align: "right", size: 16, weight: "Semibold" },
      grandTotalValue: {
        align: "right",
        size: 24,
        weight: "Semibold",
        accent: true
      },
      amountDue: { align: "left", size: 24, weight: "Semibold" },
      amountDueLabel: { align: "left", size: 12, weight: "Normal", muted: true }
    }
  },
  // A band in a wash of the accent colour across the top holds the logo, the
  // title and what is owed; the totals sit in a box of the same wash
  // (issue #273).
  band: {
    parts: {
      header: "band",
      parties: "three-column",
      items: "ruled",
      totals: "tinted-box",
      foot: "two-column"
    },
    roles: {
      title: { align: "left", size: 44, weight: "Medium", accent: true },
      sectionLabel: { align: "left", size: 12, weight: "Normal", muted: true },
      sectionContent: { align: "left", size: 14, weight: "Normal" },
      termsContent: { align: "left", size: 13, weight: "Normal" },
      detailLabel: { align: "left", size: 12, weight: "Normal", muted: true },
      detailValue: { align: "left", size: 14, weight: "Normal" },
      tableHeaderLeft: {
        align: "left",
        size: 12,
        weight: "Normal",
        muted: true
      },
      tableHeaderCenter: {
        align: "center",
        size: 12,
        weight: "Normal",
        muted: true
      },
      tableHeaderRight: {
        align: "right",
        size: 12,
        weight: "Normal",
        muted: true
      },
      tableRowLeft: { align: "left", size: 14, weight: "Normal" },
      tableRowCenter: { align: "center", size: 14, weight: "Normal" },
      tableRowRight: { align: "right", size: 14, weight: "Normal" },
      totalsLabel: { align: "right", size: 14, weight: "Normal" },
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
      },
      amountDue: { align: "right", size: 30, weight: "Semibold" },
      amountDueLabel: {
        align: "right",
        size: 12,
        weight: "Normal",
        muted: true
      }
    }
  },
  // The title, then the number and dates in a soft rounded strip across the
  // page, and what is owed beside the two parties (issue #273).
  strip: {
    parts: {
      header: "title-strip",
      parties: "with-amount",
      items: "ruled",
      totals: "right-column",
      foot: "two-column"
    },
    roles: {
      title: { align: "left", size: 34, weight: "Medium", accent: true },
      sectionLabel: { align: "left", size: 12, weight: "Normal", muted: true },
      sectionContent: { align: "left", size: 14, weight: "Normal" },
      termsContent: { align: "left", size: 13, weight: "Normal" },
      detailLabel: { align: "left", size: 12, weight: "Normal", muted: true },
      detailValue: { align: "left", size: 14, weight: "Semibold" },
      tableHeaderLeft: {
        align: "left",
        size: 12,
        weight: "Normal",
        muted: true
      },
      tableHeaderCenter: {
        align: "center",
        size: 12,
        weight: "Normal",
        muted: true
      },
      tableHeaderRight: {
        align: "right",
        size: 12,
        weight: "Normal",
        muted: true
      },
      tableRowLeft: { align: "left", size: 14, weight: "Normal" },
      tableRowCenter: { align: "center", size: 14, weight: "Normal" },
      tableRowRight: { align: "right", size: 14, weight: "Normal" },
      totalsLabel: { align: "right", size: 14, weight: "Normal" },
      totalsValue: { align: "right", size: 14, weight: "Normal" },
      grandTotalLabel: { align: "right", size: 16, weight: "Semibold" },
      grandTotalValue: {
        align: "right",
        size: 16,
        weight: "Semibold"
      },
      amountDue: { align: "right", size: 34, weight: "Medium" },
      amountDueLabel: {
        align: "right",
        size: 12,
        weight: "Normal",
        muted: true
      }
    }
  },
  // A large title, the parties and details in three columns, and the items
  // and totals in one rounded, lightly bordered box (issue #273).
  card: {
    parts: {
      header: "title-only",
      parties: "three-column",
      items: "card",
      totals: "card-foot",
      foot: "two-column"
    },
    roles: {
      title: { align: "left", size: 36, weight: "Medium", accent: true },
      sectionLabel: { align: "left", size: 12, weight: "Normal", muted: true },
      sectionContent: { align: "left", size: 14, weight: "Normal" },
      termsContent: { align: "left", size: 13, weight: "Normal" },
      detailLabel: { align: "left", size: 12, weight: "Normal", muted: true },
      detailValue: { align: "left", size: 14, weight: "Normal" },
      tableHeaderLeft: {
        align: "left",
        size: 12,
        weight: "Normal",
        muted: true
      },
      tableHeaderCenter: {
        align: "center",
        size: 12,
        weight: "Normal",
        muted: true
      },
      tableHeaderRight: {
        align: "right",
        size: 12,
        weight: "Normal",
        muted: true
      },
      tableRowLeft: { align: "left", size: 14, weight: "Normal" },
      tableRowCenter: { align: "center", size: 14, weight: "Normal" },
      tableRowRight: { align: "right", size: 14, weight: "Normal" },
      totalsLabel: { align: "right", size: 14, weight: "Normal" },
      totalsValue: { align: "right", size: 14, weight: "Normal" },
      grandTotalLabel: { align: "right", size: 18, weight: "Semibold" },
      grandTotalValue: {
        align: "right",
        size: 18,
        weight: "Semibold",
        accent: true
      },
      amountDue: { align: "left", size: 34, weight: "Medium" },
      amountDueLabel: {
        align: "left",
        size: 12,
        weight: "Normal",
        muted: true
      }
    }
  }
};
