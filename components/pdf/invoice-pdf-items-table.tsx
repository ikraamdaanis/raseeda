import { StyleSheet, Text, View } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/types";
import { sum } from "lodash-es";
import type { ReactNode } from "react";
import { PdfColumn, PdfText } from "~/components/pdf/invoice-pdf-text";
import type {
  CurrencyConversion,
  Invoice,
  InvoiceLineItemRow,
  InvoicePaperSize,
  InvoicePartVariants
} from "~/types";
import { layoutColumns } from "~/utils/layout-columns";
import { measurePdfText } from "~/utils/measure-pdf-text";
import { withFallbackFonts } from "~/utils/pdf-fallback-fonts";
import { breakBeforeCurrency } from "~/utils/pdf-money-breaks";
import {
  PDF_PAGE_PADDING,
  PDF_PAGE_SIZES,
  pdfRoleStyle
} from "~/utils/pdf-styles";
import { printsTax } from "~/utils/section-visibility";
import {
  getAmountColumnLabel,
  getShownColumns,
  getTaxColumnLabel
} from "~/utils/table-columns";

// Cells sit 10pt apart, and the row's own padding keeps the outer ones 8pt in
// from the border.
const CELL_PADDING_X = 5;
const CELL_PADDING_Y = 8;
const ROW_PADDING_X = 3;

// A header line wider than this wraps between its words rather than widening
// its column.
const HEADER_LINE_MAX_WIDTH = 80;

// The width the columns share: the page inside its margins, less the table's
// border and the rows' padding. Letter is 17pt wider than A4.
function getTableInnerWidth(paperSize: InvoicePaperSize) {
  return (
    PDF_PAGE_SIZES[paperSize].width -
    PDF_PAGE_PADDING * 2 -
    2 -
    ROW_PADDING_X * 2
  );
}

// How wide a text sets in the table, a header line as wide as it is once it
// wraps between its words.
function measureTableText(text: string, style: Style, part: "header" | "cell") {
  const width = measurePdfText(text, style);

  if (part === "cell" || width <= HEADER_LINE_MAX_WIDTH) return width;

  const wordWidths = text.split(/\s+/).map(word => measurePdfText(word, style));

  return Math.max(HEADER_LINE_MAX_WIDTH, ...wordWidths);
}

// A line of text's height as a share of its font size, a little over what
// any invoice font sets (from 1.2 in Bricolage Grotesque to 1.32 in
// JetBrains Mono), so a row's height is never guessed short.
const LINE_HEIGHT = 1.35;

// A row this much of the page's height or taller may continue on the next
// page. Any shorter row moves to the next page whole.
const SPLITTABLE_ROW_SHARE = 0.5;

// About how tall a text sets in a column: its lines, each as many as its
// width needs.
function estimateTextHeight(text: string, style: Style, columnWidth: number) {
  const lineCount = sum(
    text
      .split("\n")
      .map(line =>
        Math.max(1, Math.ceil(measurePdfText(line, style) / columnWidth))
      )
  );

  return lineCount * Number(style.fontSize ?? 12) * LINE_HEIGHT;
}

// The room a row that can split needs to start on a page: its padding and a
// few lines.
const FIRST_LINES_HEIGHT = 60;

// The line every frame draws under the table's last row.
const FRAME_BORDER_WIDTH = 1;

// The lines the header and first row bring with them: the frame's top
// border, and the rule under each.
const LEAD_RULES_HEIGHT = FRAME_BORDER_WIDTH * 3;

// Boxed has a border all round; ruled only the lines between rows and one
// under the last; a card has rounder corners and no bottom ones, since the
// totals close it.
const TABLE_FRAMES: Record<InvoicePartVariants["items"], Style> = {
  boxed: {
    borderWidth: FRAME_BORDER_WIDTH,
    borderRadius: 4,
    overflow: "hidden"
  },
  ruled: { borderBottomWidth: FRAME_BORDER_WIDTH },
  card: {
    borderWidth: FRAME_BORDER_WIDTH,
    borderTopLeftRadius: 9,
    borderTopRightRadius: 9,
    overflow: "hidden"
  }
};

const cellStyles = StyleSheet.create({
  cell: {
    paddingVertical: CELL_PADDING_Y,
    paddingHorizontal: CELL_PADDING_X
  }
});

// A cell of the header or of a row, which tells its text the room it has.
function TableCell({
  style,
  textWidth,
  children
}: {
  style: Style;
  textWidth: number;
  children: ReactNode;
}) {
  return (
    <View style={[cellStyles.cell, style]}>
      <PdfColumn width={textWidth}>{children}</PdfColumn>
    </View>
  );
}

export function InvoicePdfItemsTable({
  invoice,
  lineItems,
  conversion,
  hasTaxColumn,
  frame = "boxed"
}: {
  invoice: Invoice;
  lineItems: InvoiceLineItemRow[];
  conversion: CurrencyConversion | null;
  hasTaxColumn: boolean;
  frame?: InvoicePartVariants["items"];
}) {
  const theme = invoice.theme;
  const labels = invoice.tableSettings.columnLabels;

  const columns = getShownColumns({
    columns: invoice.tableSettings.columns,
    items: lineItems,
    isPrinted: true
  });
  const headerStyle = pdfRoleStyle(theme, "tableHeaderRight");
  const cellStyle = pdfRoleStyle(theme, "tableRowRight");
  const amountLabel = getAmountColumnLabel(labels, printsTax(invoice));
  const layout = layoutColumns({
    columns: { ...columns, tax: hasTaxColumn },
    rows: lineItems,
    labels: {
      ...labels,
      tax: getTaxColumnLabel(labels, invoice.labels),
      amount: amountLabel
    },
    conversion,
    tableWidth: getTableInnerWidth(invoice.paperSize),
    measure: (text, part) =>
      measureTableText(text, part === "header" ? headerStyle : cellStyle, part)
  });
  const descriptionWidth = {
    flexGrow: 1,
    flexShrink: 0,
    flexBasis: 0,
    minWidth: `${layout.descriptionMinShare * 100}%`
  };

  // The room a description's text has: what the other columns leave, and
  // never less than its share. Columns too wide to leave it that are
  // squeezed, each by the same part of its width.
  const tableInnerWidth = getTableInnerWidth(invoice.paperSize);
  const figuresWidth = sum(layout.columns.map(column => column.width));
  const descriptionCellWidth = Math.max(
    tableInnerWidth - figuresWidth,
    tableInnerWidth * layout.descriptionMinShare
  );
  const columnSqueeze = Math.min(
    1,
    (tableInnerWidth - descriptionCellWidth) / Math.max(1, figuresWidth)
  );
  const descriptionTextWidth = descriptionCellWidth - CELL_PADDING_X * 2;
  const descriptionStyle = pdfRoleStyle(theme, "tableRowLeft");
  const pageContentHeight =
    PDF_PAGE_SIZES[invoice.paperSize].height - PDF_PAGE_PADDING * 2;

  const unitStyle = pdfRoleStyle(theme, "tableRowCenter");

  // react-pdf can't continue a row it's told not to split: one taller than
  // the page lost every line past the page's foot (issue #296). So a row
  // that could be taller than the page is left free to split, its lines
  // carrying on under the repeated header.
  // A row is as tall as the taller of its description and its unit, the two
  // cells that wrap.
  function getRowTextHeight(row: InvoiceLineItemRow) {
    return Math.max(
      estimateTextHeight(
        row.description,
        descriptionStyle,
        descriptionTextWidth
      ),
      columns.unit
        ? estimateTextHeight(
            row.unit,
            unitStyle,
            Math.max(1, getColumnTextWidth("unit"))
          )
        : 0
    );
  }

  function canSplit(row: InvoiceLineItemRow) {
    return getRowTextHeight(row) > pageContentHeight * SPLITTABLE_ROW_SHARE;
  }

  // The header repeats on every page (`fixed`), which leaves react-pdf
  // nothing to keep it with the first row: where only the header fitted, it
  // printed alone at the page's foot (issue #298). So an empty block ahead
  // of the table asks for the room the header and the first row need, and
  // takes the table to the next page with it when there's less. A first row
  // that can split only needs room to start.
  const firstRow = lineItems.at(0);
  const headerHeight =
    Math.max(
      ...[
        labels.description,
        labels.quantity,
        labels.unitPrice,
        amountLabel
      ].map(label =>
        estimateTextHeight(label, headerStyle, HEADER_LINE_MAX_WIDTH)
      )
    ) +
    (conversion ? Number(headerStyle.fontSize ?? 12) * LINE_HEIGHT : 0) +
    CELL_PADDING_Y * 2;
  const firstRowHeight =
    firstRow && !canSplit(firstRow)
      ? getRowTextHeight(firstRow) + CELL_PADDING_Y * 2
      : FIRST_LINES_HEIGHT;

  // A row whose figures don't fit squeezes its columns, wrapping a figure
  // rather than clipping it at the table's edge.
  function getColumnWidth(id: (typeof layout.columns)[number]["id"]) {
    const width = layout.columns.find(column => column.id === id)?.width ?? 0;

    return { width, flexShrink: 1 };
  }

  // The room a column's text has once the row has squeezed it.
  function getColumnTextWidth(id: (typeof layout.columns)[number]["id"]) {
    return getColumnWidth(id).width * columnSqueeze - CELL_PADDING_X * 2;
  }

  const styles = StyleSheet.create({
    table: {
      display: "flex",
      width: "100%",
      ...TABLE_FRAMES[frame],
      borderColor: invoice.tableSettings.borderColor
    },
    tableHeader: {
      flexDirection: "row",
      paddingHorizontal: ROW_PADDING_X,
      backgroundColor: invoice.tableSettings.backgroundColor,
      borderBottomWidth: 1,
      borderBottomColor: invoice.tableSettings.borderColor
    },
    tableRow: {
      flexDirection: "row",
      paddingHorizontal: ROW_PADDING_X,
      borderBottomWidth: 1,
      borderBottomColor: invoice.tableSettings.borderColor
    },
    tableLastRow: {
      flexDirection: "row",
      paddingHorizontal: ROW_PADDING_X
    }
  });

  // The frame's bottom border comes after the last row. A last row that
  // fitted its page with no room for the border left react-pdf carrying the
  // table over for the border alone, its repeated header over no rows. So
  // the last row asks for the border's room, and moves to the next page
  // with it.
  return (
    <>
      <View
        minPresenceAhead={headerHeight + firstRowHeight + LEAD_RULES_HEIGHT}
      />
      <View style={styles.table}>
        <View
          fixed
          style={[
            styles.tableHeader,
            { borderTopLeftRadius: 4, borderTopRightRadius: 4 }
          ]}
        >
          <TableCell style={descriptionWidth} textWidth={descriptionTextWidth}>
            <PdfText style={pdfRoleStyle(theme, "tableHeaderLeft")}>
              {labels.description}
            </PdfText>
          </TableCell>
          {columns.quantityAndPrice && (
            <TableCell
              style={getColumnWidth("quantity")}
              textWidth={getColumnTextWidth("quantity")}
            >
              <PdfText style={pdfRoleStyle(theme, "tableHeaderCenter")}>
                {labels.quantity}
              </PdfText>
            </TableCell>
          )}
          {columns.unit && (
            <TableCell
              style={getColumnWidth("unit")}
              textWidth={getColumnTextWidth("unit")}
            >
              <PdfText style={pdfRoleStyle(theme, "tableHeaderCenter")}>
                {labels.unit}
              </PdfText>
            </TableCell>
          )}
          {columns.quantityAndPrice && (
            <TableCell
              style={getColumnWidth("unitPrice")}
              textWidth={getColumnTextWidth("unitPrice")}
            >
              <PdfText style={pdfRoleStyle(theme, "tableHeaderCenter")}>
                {labels.unitPrice}
              </PdfText>
              {conversion && (
                <PdfText style={pdfRoleStyle(theme, "tableHeaderCenter")}>
                  {conversion.fromCode}
                </PdfText>
              )}
            </TableCell>
          )}
          {hasTaxColumn && (
            <TableCell
              style={getColumnWidth("tax")}
              textWidth={getColumnTextWidth("tax")}
            >
              <PdfText style={pdfRoleStyle(theme, "tableHeaderCenter")}>
                {getTaxColumnLabel(labels, invoice.labels)}
              </PdfText>
            </TableCell>
          )}
          <TableCell
            style={getColumnWidth("amount")}
            textWidth={getColumnTextWidth("amount")}
          >
            <PdfText style={pdfRoleStyle(theme, "tableHeaderRight")}>
              {amountLabel}
            </PdfText>
            {conversion && (
              <PdfText style={pdfRoleStyle(theme, "tableHeaderRight")}>
                {conversion.fromCode}
              </PdfText>
            )}
          </TableCell>
          {conversion && (
            <TableCell
              style={getColumnWidth("convertedAmount")}
              textWidth={getColumnTextWidth("convertedAmount")}
            >
              <PdfText style={pdfRoleStyle(theme, "tableHeaderRight")}>
                {amountLabel}
              </PdfText>
              <PdfText style={pdfRoleStyle(theme, "tableHeaderRight")}>
                {conversion.toCode}
              </PdfText>
            </TableCell>
          )}
        </View>
        {lineItems.map((row, index) => {
          const isLastItem = index === lineItems.length - 1;

          return (
            <View
              key={row.id}
              wrap={canSplit(row)}
              minPresenceAhead={isLastItem ? FRAME_BORDER_WIDTH : undefined}
              style={isLastItem ? styles.tableLastRow : styles.tableRow}
            >
              <TableCell
                style={descriptionWidth}
                textWidth={descriptionTextWidth}
              >
                <PdfText style={descriptionStyle}>{row.description}</PdfText>
              </TableCell>
              {columns.quantityAndPrice && (
                <TableCell
                  style={getColumnWidth("quantity")}
                  textWidth={getColumnTextWidth("quantity")}
                >
                  <PdfText style={pdfRoleStyle(theme, "tableRowCenter")}>
                    {row.quantity}
                  </PdfText>
                </TableCell>
              )}
              {columns.unit && (
                <TableCell
                  style={getColumnWidth("unit")}
                  textWidth={getColumnTextWidth("unit")}
                >
                  <PdfText style={pdfRoleStyle(theme, "tableRowCenter")}>
                    {row.unit}
                  </PdfText>
                </TableCell>
              )}
              {columns.quantityAndPrice && (
                <TableCell
                  style={getColumnWidth("unitPrice")}
                  textWidth={getColumnTextWidth("unitPrice")}
                >
                  <Text
                    style={withFallbackFonts(
                      pdfRoleStyle(theme, "tableRowCenter"),
                      row.unitPrice
                    )}
                    hyphenationCallback={breakBeforeCurrency}
                  >
                    {row.unitPrice}
                  </Text>
                </TableCell>
              )}
              {hasTaxColumn && (
                <TableCell
                  style={getColumnWidth("tax")}
                  textWidth={getColumnTextWidth("tax")}
                >
                  <PdfText style={pdfRoleStyle(theme, "tableRowCenter")}>
                    {row.tax}
                  </PdfText>
                </TableCell>
              )}
              <TableCell
                style={getColumnWidth("amount")}
                textWidth={getColumnTextWidth("amount")}
              >
                <Text
                  style={withFallbackFonts(
                    pdfRoleStyle(theme, "tableRowRight"),
                    row.amount
                  )}
                  hyphenationCallback={breakBeforeCurrency}
                >
                  {row.amount}
                </Text>
              </TableCell>
              {conversion && (
                <TableCell
                  style={getColumnWidth("convertedAmount")}
                  textWidth={getColumnTextWidth("convertedAmount")}
                >
                  <Text
                    style={withFallbackFonts(
                      pdfRoleStyle(theme, "tableRowRight"),
                      row.convertedAmount ?? ""
                    )}
                    hyphenationCallback={breakBeforeCurrency}
                  >
                    {row.convertedAmount}
                  </Text>
                </TableCell>
              )}
            </View>
          );
        })}
      </View>
    </>
  );
}
