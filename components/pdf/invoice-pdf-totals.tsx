import { StyleSheet, Text, View } from "@react-pdf/renderer";
import type { CurrencyConversion, Invoice, InvoiceSummaryRow } from "~/types";
import { buildExchangeRateLine } from "~/utils/currency-conversion";
import { formatPlainNumber } from "~/utils/format-number";
import { getPrintedLanguage } from "~/utils/label-preset";
import { pdfRoleStyle } from "~/utils/pdf-styles";

// Two columns, as in the editor: the labels right-aligned, 36pt (the
// editor's 3rem) left of values as wide as the widest one. A label and its
// value share a size, so the rows of the two columns line up. A label stays on
// one line, as it is in the editor, so the rows can't drift apart: one wider
// than half the page ends in an ellipsis rather than running off its edge.
// The table's bottom margin spaces the totals, the same 20pt the details
// leave above the table.
const styles = StyleSheet.create({
  // The gap under the items table is the totals' own: react-pdf moves a
  // table whose rows fit a page but whose bottom margin doesn't to the next
  // page whole (issue #244).
  totalSection: {
    marginTop: 20,
    alignItems: "flex-end"
  },
  columns: {
    flexDirection: "row",
    gap: 36
  },
  // react-pdf sizes text to its content, so the cap is a percentage rather
  // than whatever room the values leave.
  labels: {
    alignItems: "flex-end",
    maxWidth: "50%"
  },
  label: {
    maxLines: 1,
    textOverflow: "ellipsis"
  },
  values: {
    flexShrink: 0,
    alignItems: "flex-end"
  },
  cell: {
    marginBottom: 5
  },
  exchangeRate: {
    marginTop: 6,
    textAlign: "right"
  },
  cardFoot: {
    alignItems: "flex-end",
    borderWidth: 1,
    borderTopWidth: 0,
    borderBottomLeftRadius: 9,
    borderBottomRightRadius: 9,
    paddingHorizontal: 12,
    paddingTop: 9,
    paddingBottom: 4
  },
  // The editor's box at the PDF's 0.75 scale; the last row's own margin
  // makes up the rest of the bottom.
  box: {
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingTop: 9,
    paddingBottom: 4
  }
});

// The closing rows, which move to the next page whole rather than split, so
// a page never ends on a total that isn't what's owed (issue #220).
export function InvoicePdfTotals({
  invoice,
  summaryRows,
  conversion,
  boxColour,
  isCardFoot = false
}: {
  invoice: Invoice;
  summaryRows: InvoiceSummaryRow[];
  conversion: CurrencyConversion | null;
  // Given, the rows sit in a rounded box of this colour.
  boxColour?: string;
  // The foot of the items' card: the table's colours, joined to its last row.
  isCardFoot?: boolean;
}) {
  const theme = invoice.theme;
  const rows = summaryRows.filter(row => row.isVisible);

  return (
    <View
      style={
        isCardFoot
          ? [
              styles.cardFoot,
              {
                backgroundColor: invoice.tableSettings.backgroundColor,
                borderColor: invoice.tableSettings.borderColor
              }
            ]
          : styles.totalSection
      }
      wrap={false}
    >
      <View
        style={
          boxColour
            ? [styles.columns, styles.box, { backgroundColor: boxColour }]
            : styles.columns
        }
      >
        <View style={styles.labels}>
          {rows.map(row => (
            <Text
              key={`${row.id}-${row.label}`}
              style={{
                ...pdfRoleStyle(
                  theme,
                  row.isTotal ? "grandTotalLabel" : "totalsLabel"
                ),
                ...styles.label,
                ...styles.cell
              }}
            >
              {row.percentage === undefined
                ? row.label
                : `${row.label} ${formatPlainNumber(row.percentage, invoice.numberFormat)}%`}
            </Text>
          ))}
        </View>
        <View style={styles.values}>
          {rows.map(row => (
            <Text
              key={`${row.id}-${row.label}`}
              style={{
                ...pdfRoleStyle(
                  theme,
                  row.isTotal ? "grandTotalValue" : "totalsValue"
                ),
                ...styles.cell
              }}
            >
              {row.value}
            </Text>
          ))}
        </View>
      </View>
      {conversion && invoice.currencyConversion.showRate && (
        <Text
          style={{
            ...pdfRoleStyle(theme, "totalsLabel"),
            ...styles.exchangeRate
          }}
        >
          {buildExchangeRateLine({
            conversion,
            currencyConversion: invoice.currencyConversion,
            dateFormat: invoice.dateFormat,
            numberFormat: invoice.numberFormat,
            language: getPrintedLanguage(invoice)
          })}
        </Text>
      )}
    </View>
  );
}
