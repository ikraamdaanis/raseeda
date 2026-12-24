import { StyleSheet, Text, View } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import { InvoicePdfParty } from "~/components/pdf/invoice-pdf-header";
import type { Invoice, InvoiceDetailRow } from "~/types";
import {
  DETAILS_COLUMN_GAP,
  getDetailLabelWidth
} from "~/utils/detail-label-width";
import { measurePdfText } from "~/utils/measure-pdf-text";
import { PDF_ROW_LINE_HEIGHT, pdfRoleStyle } from "~/utils/pdf-styles";
import { getPrintedSections } from "~/utils/section-visibility";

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
  stacked = false
}: {
  invoice: Invoice;
  detailRows: InvoiceDetailRow[];
  // Each label over its value, rather than left of it.
  stacked?: boolean;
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

  if (stacked) {
    return (
      <View style={styles.stackedRows}>
        {visibleDetailRows.map(row => (
          <View key={row.id}>
            <Text style={labelStyle}>{row.label}</Text>
            <Text
              style={{
                lineHeight: PDF_ROW_LINE_HEIGHT,
                ...pdfRoleStyle(theme, "detailValue")
              }}
            >
              {row.value}
            </Text>
          </View>
        ))}
      </View>
    );
  }

  return (
    <View>
      {visibleDetailRows.map(row => (
        <View key={row.id} style={styles.detailsField}>
          <Text style={{ ...labelStyle, width: labelWidth }}>{row.label}</Text>
          <Text
            style={{
              ...styles.detailsValue,
              ...pdfRoleStyle(theme, "detailValue")
            }}
          >
            {row.value}
          </Text>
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
        <View style={styles.column}>{left}</View>
        <View style={styles.column}>{right}</View>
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
      {children.map((column, index) => (
        <View key={index} style={styles.column}>
          {column}
        </View>
      ))}
    </View>
  );
}
