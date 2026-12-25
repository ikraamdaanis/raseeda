import { StyleSheet, View } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import { InvoicePdfParty } from "~/components/pdf/invoice-pdf-header";
import { PdfColumn, PdfText } from "~/components/pdf/invoice-pdf-text";
import type { Invoice, InvoiceDetailRow } from "~/types";
import {
  DETAILS_COLUMN_GAP,
  getDetailLabelWidth
} from "~/utils/detail-label-width";
import { measurePdfText } from "~/utils/measure-pdf-text";
import { getTintColour } from "~/utils/muted-colour";
import { PDF_ROW_LINE_HEIGHT, pdfRoleStyle } from "~/utils/pdf-styles";
import { getPrintedSections } from "~/utils/section-visibility";

const STRIP_PADDING_X = 12;
const STRIP_CELL_SHARE = 0.25;
const STRIP_CELL_GAP = 9;

const styles = StyleSheet.create({
  detailsSection: {
    marginBottom: 20
  },
  detailsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: DETAILS_COLUMN_GAP
  },
  column: {
    flex: 1
  },
  shippingBlock: {
    marginTop: 12
  },
  detailsField: {
    flexDirection: "row",
    alignItems: "center"
  },
  detailsLabel: {
    fontSize: 10,
    lineHeight: PDF_ROW_LINE_HEIGHT
  },
  detailsValue: {
    flex: 1,
    lineHeight: PDF_ROW_LINE_HEIGHT
  },
  // The editor's 12px between stacked details, at the PDF's 0.75 scale.
  stackedRows: {
    gap: 9
  },
  // Four to a line: a quarter of the strip each, less the gaps' share.
  strip: {
    flexDirection: "row",
    flexWrap: "wrap",
    borderRadius: 6,
    paddingHorizontal: STRIP_PADDING_X,
    paddingVertical: 9,
    rowGap: 9
  },
  stripCell: {
    width: `${STRIP_CELL_SHARE * 100}%`,
    paddingRight: STRIP_CELL_GAP
  },
  threeColumns: {
    marginTop: 22.5,
    marginBottom: 20,
    flexDirection: "row",
    gap: DETAILS_COLUMN_GAP
  }
});

// The number, dates and the rest of the details, a row each, the labels in
// one column as wide as the widest.
export function InvoicePdfDetailRows({
  invoice,
  detailRows,
  arrangement = "rows"
}: {
  invoice: Invoice;
  detailRows: InvoiceDetailRow[];
  // In rows, each label sits left of its value; stacked, over it; in a strip,
  // the stacked details run across the page, four to a line, on a wash of the
  // text colour.
  arrangement?: "rows" | "stacked" | "strip";
}) {
  const theme = invoice.theme;
  // Optional detail rows (PO number, service period) only appear once filled;
  // the always-present rows (number, dates) render even when blank.
  const visibleDetailRows = detailRows.filter(
    row => !row.isOptional || row.value.trim().length > 0
  );
  const labelStyle = {
    ...styles.detailsLabel,
    ...pdfRoleStyle(theme, "detailLabel")
  };
  const labelWidth = getDetailLabelWidth({
    labels: visibleDetailRows.map(row => row.label),
    paperSize: invoice.paperSize,
    measure: label => measurePdfText(label, labelStyle)
  });

  if (arrangement !== "rows") {
    return (
      <View
        style={
          arrangement === "strip"
            ? [
                styles.strip,
                { backgroundColor: getTintColour(theme.textColor, "soft") }
              ]
            : styles.stackedRows
        }
      >
        <PdfColumn
          width={rowWidth =>
            arrangement === "strip"
              ? (rowWidth - STRIP_PADDING_X * 2) * STRIP_CELL_SHARE -
                STRIP_CELL_GAP
              : rowWidth
          }
        >
          {visibleDetailRows.map(row => (
            <View
              key={row.id}
              style={arrangement === "strip" ? styles.stripCell : undefined}
            >
              <PdfText style={labelStyle}>{row.label}</PdfText>
              <PdfText
                style={{
                  lineHeight: PDF_ROW_LINE_HEIGHT,
                  ...pdfRoleStyle(theme, "detailValue")
                }}
              >
                {row.value}
              </PdfText>
            </View>
          ))}
        </PdfColumn>
      </View>
    );
  }

  return (
    <View>
      {visibleDetailRows.map(row => (
        <View key={row.id} style={styles.detailsField}>
          <PdfText style={{ ...labelStyle, width: labelWidth }}>
            {row.label}
          </PdfText>
          <PdfColumn width={columnWidth => columnWidth - labelWidth}>
            <PdfText
              style={{
                ...styles.detailsValue,
                ...pdfRoleStyle(theme, "detailValue")
              }}
            >
              {row.value}
            </PdfText>
          </PdfColumn>
        </View>
      ))}
    </View>
  );
}

// The client, and where it ships to when that prints.
export function InvoicePdfClient({ invoice }: { invoice: Invoice }) {
  return (
    <>
      <InvoicePdfParty theme={invoice.theme} party={invoice.client} />
      {getPrintedSections(invoice).shipping && (
        <View style={styles.shippingBlock}>
          <InvoicePdfParty theme={invoice.theme} party={invoice.shipping} />
        </View>
      )}
    </>
  );
}

// Two columns side by side under the header.
export function InvoicePdfColumns({
  left,
  right
}: {
  left: ReactNode;
  right: ReactNode;
}) {
  return (
    <View style={styles.detailsSection}>
      <View style={styles.detailsRow}>
        <PdfColumn width={rowWidth => (rowWidth - DETAILS_COLUMN_GAP) / 2}>
          <View style={styles.column}>{left}</View>
          <View style={styles.column}>{right}</View>
        </PdfColumn>
      </View>
    </View>
  );
}

// Three columns side by side under the header.
export function InvoicePdfThreeColumns({
  children
}: {
  children: ReactNode[];
}) {
  return (
    <View style={styles.threeColumns}>
      <PdfColumn
        width={rowWidth =>
          (rowWidth - DETAILS_COLUMN_GAP * (children.length - 1)) /
          children.length
        }
      >
        {children.map((column, index) => (
          <View key={index} style={styles.column}>
            {column}
          </View>
        ))}
      </PdfColumn>
    </View>
  );
}
