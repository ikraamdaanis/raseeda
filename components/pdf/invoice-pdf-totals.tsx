import { StyleSheet, Text, View } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/types";
import type { ReactNode } from "react";
import { PdfColumn, PdfText } from "~/components/pdf/invoice-pdf-text";
import type {
  CurrencyConversion,
  Invoice,
  InvoiceSummaryRow,
  InvoiceTheme
} from "~/types";
import { buildExchangeRateLine } from "~/utils/exchange-rate-line";
import { formatPlainNumber } from "~/utils/format-number";
import { getPrintedLanguage } from "~/utils/label-preset";
import { measurePdfText } from "~/utils/measure-pdf-text";
import { withFallbackFonts } from "~/utils/pdf-fallback-fonts";
import {
  PDF_PAGE_PADDING,
  PDF_PAGE_SIZES,
  pdfRoleStyle
} from "~/utils/pdf-styles";

// Two columns, as in the editor: the labels right-aligned, 36pt (the
// editor's 3rem) left of values as wide as the widest one. Each row is a
// label and its value, so a label too long for the room left of the values
// wraps onto more lines and its value stays beside it, rather than running
// under the figure (issue #295). The table's bottom margin spaces the
// totals, the same 20pt the details leave above the table.
const COLUMN_GAP = 36;

// What a box round the rows takes from the page's width: its padding, and a
// card's border.
const BOX_PADDING_X = 12;
const BOX_INSET = BOX_PADDING_X * 2;
const CARD_FOOT_INSET = BOX_INSET + 2;

const styles = StyleSheet.create({
  // The gap under the items table is the totals' own: react-pdf moves a
  // table whose rows fit a page but whose bottom margin doesn't to the next
  // page whole (issue #244).
  totalSection: {
    marginTop: 20,
    alignItems: "flex-end"
  },
  // As wide as its widest row, and no wider than the page.
  rows: {
    maxWidth: "100%"
  },
  row: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: COLUMN_GAP
  },
  // A figure keeps its own width against the right edge, in a column as wide
  // as the widest figure.
  value: {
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
    paddingHorizontal: BOX_PADDING_X,
    paddingTop: 9,
    paddingBottom: 4
  },
  // The editor's box at the PDF's 0.75 scale; the last row's own margin
  // makes up the rest of the bottom. The rate line has no margin under it,
  // so a box or a card's foot that ends on it has the whole padding.
  box: {
    alignItems: "flex-end",
    maxWidth: "100%",
    borderRadius: 6,
    paddingHorizontal: BOX_PADDING_X,
    paddingTop: 9,
    paddingBottom: 4
  },
  boxWithRate: {
    paddingBottom: 9
  }
});

function getValueStyle(theme: InvoiceTheme, row: InvoiceSummaryRow) {
  return pdfRoleStyle(theme, row.isTotal ? "grandTotalValue" : "totalsValue");
}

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
  // Given, the rows and the rate line sit in a rounded box of this colour.
  boxColour?: string;
  // The foot of the items' card: the table's colours, joined to its last row.
  isCardFoot?: boolean;
}) {
  const theme = invoice.theme;
  const rows = summaryRows.filter(row => row.isVisible);
  const hasRate = !!conversion && invoice.currencyConversion.showRate;
  // The values' column: as wide as the widest figure, so every label ends at
  // the same place.
  const valueWidth = Math.max(
    0,
    ...rows.map(row => measurePdfText(row.value, getValueStyle(theme, row)))
  );
  // The room left of the values, which a longer label wraps in. It's given
  // to the label as a width: react-pdf doesn't set a text again once flexbox
  // has shrunk it, so a label left to shrink would print over its value.
  const inset = isCardFoot ? CARD_FOOT_INSET : boxColour ? BOX_INSET : 0;
  const labelMaxWidth = Math.max(
    0,
    PDF_PAGE_SIZES[invoice.paperSize].width -
      PDF_PAGE_PADDING * 2 -
      inset -
      COLUMN_GAP -
      valueWidth
  );

  return (
    <TotalsFrame
      style={
        isCardFoot
          ? [
              styles.cardFoot,
              {
                backgroundColor: invoice.tableSettings.backgroundColor,
                borderColor: invoice.tableSettings.borderColor
              },
              hasRate ? styles.boxWithRate : {}
            ]
          : styles.totalSection
      }
      boxStyle={
        boxColour
          ? [
              styles.box,
              { backgroundColor: boxColour },
              hasRate ? styles.boxWithRate : {}
            ]
          : undefined
      }
      wrap={false}
    >
      <View style={styles.rows}>
        {rows.map(row => (
          <View key={`${row.id}-${row.label}`} style={styles.row}>
            <PdfText
              style={{
                ...pdfRoleStyle(
                  theme,
                  row.isTotal ? "grandTotalLabel" : "totalsLabel"
                ),
                ...styles.cell,
                maxWidth: labelMaxWidth
              }}
            >
              {row.percentage === undefined
                ? row.label
                : `${row.label} ${formatPlainNumber(row.percentage, invoice.numberFormat)}%`}
            </PdfText>
            <View style={[styles.value, { minWidth: valueWidth }]}>
              <Text
                style={withFallbackFonts(
                  { ...getValueStyle(theme, row), ...styles.cell },
                  row.value
                )}
              >
                {row.value}
              </Text>
            </View>
          </View>
        ))}
      </View>
      {hasRate && (
        <PdfColumn width={rowWidth => rowWidth - inset}>
          <PdfText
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
          </PdfText>
        </PdfColumn>
      )}
    </TotalsFrame>
  );
}

// The totals' block, which never splits across pages. Given a box, the rows
// and the rate line sit inside it, as they do in the editor (issue #292).
function TotalsFrame({
  style,
  boxStyle,
  wrap,
  children
}: {
  style: Style | Style[];
  boxStyle?: Style[];
  wrap: boolean;
  children: ReactNode;
}) {
  return (
    <View style={style} wrap={wrap}>
      {boxStyle ? <View style={boxStyle}>{children}</View> : children}
    </View>
  );
}
