import { clamp, max, sum } from "lodash-es";
import type { CurrencyConversion, InvoiceLineItemRow } from "~/types";

// However long the figures, the description keeps some of the table.
const DESCRIPTION_MIN_SHARE = 0.15;

// Room a column has beyond its text: the space between one column's figures
// and the next column's.
const CELL_PADDING = 10;

// Room a column takes beyond that where the table has it, so the figures
// don't crowd. A table short of room gives it up before the description
// gives up its share, or a description line that would fit on one line
// wraps.
const COLUMN_SPARE_WIDTH = 12;

// The unit is the one column of words rather than figures. Where the columns
// leave the description less than its share, it gives up room before any
// figure does, wrapping between its words (issue #317): never narrower than
// its header or its longest word, but for a word longer than
// `UNIT_WORD_MAX_SHARE` of the table (a string with no spaces), which is
// broken to fit.
const UNIT_WORD_MAX_SHARE = 0.15;

function narrowUnitColumn<TColumn extends { id: string; width: number }>(
  columns: TColumn[],
  overflow: number,
  minWidth: number
) {
  if (overflow <= 0) return columns;

  return columns.map(column =>
    column.id === "unit"
      ? {
          ...column,
          width: Math.max(
            Math.min(column.width, minWidth),
            column.width - overflow
          )
        }
      : column
  );
}

// The line-item table's columns, for the canvas and the PDF alike, in the
// units the measurer and the table's width share. Every column but the
// description holds its header lines and each row's figure, and is as wide as
// the widest of them plus its padding, but for a long unit, which wraps. The description keeps its share, or
// more to hold its widest line that could fit unwrapped, and the room left is
// split evenly between the other columns, up to its cap. `columnGap` is the
// space a medium puts between columns besides their padding.
export function layoutColumns({
  columns,
  rows,
  labels,
  conversion,
  tableWidth,
  columnGap = 0,
  measure
}: {
  columns: { quantityAndPrice: boolean; unit: boolean; tax: boolean };
  rows: Pick<
    InvoiceLineItemRow,
    | "description"
    | "quantity"
    | "unit"
    | "unitPrice"
    | "tax"
    | "amount"
    | "convertedAmount"
  >[];
  labels: {
    quantity: string;
    unit: string;
    unitPrice: string;
    tax: string;
    amount: string;
  };
  conversion: Pick<CurrencyConversion, "fromCode" | "toCode"> | null;
  tableWidth: number;
  columnGap?: number;
  measure: (text: string, part: "header" | "cell") => number;
}) {
  const fromCode = conversion ? [conversion.fromCode] : [];
  const shownColumns = [
    {
      id: "quantity" as const,
      isShown: columns.quantityAndPrice,
      header: [labels.quantity],
      cells: rows.map(row => row.quantity)
    },
    {
      id: "unit" as const,
      isShown: columns.unit,
      header: [labels.unit],
      cells: rows.map(row => row.unit)
    },
    {
      id: "unitPrice" as const,
      isShown: columns.quantityAndPrice,
      header: [labels.unitPrice, ...fromCode],
      cells: rows.map(row => row.unitPrice)
    },
    {
      id: "tax" as const,
      isShown: columns.tax,
      header: [labels.tax],
      cells: rows.map(row => row.tax)
    },
    {
      id: "amount" as const,
      isShown: true,
      header: [labels.amount, ...fromCode],
      cells: rows.map(row => row.amount)
    },
    {
      id: "convertedAmount" as const,
      isShown: conversion !== null,
      header: [labels.amount, conversion?.toCode ?? ""],
      cells: rows.map(row => row.convertedAmount ?? "")
    }
  ].filter(column => column.isShown);
  const natural = shownColumns.map(({ id, header, cells }) => {
    const textWidth = Math.max(
      0,
      ...header.map(line => measure(line, "header")),
      ...cells.map(cell => measure(cell, "cell"))
    );

    // A point spare, so rounding never pushes a figure onto a second line.
    return {
      id,
      header,
      cells,
      width: Math.ceil(textWidth) + 1 + CELL_PADDING
    };
  });
  const gapsWidth = columnGap * natural.length;
  const unitWords = rows.flatMap(row => row.unit.split(/[ \n\t]+/));
  const measured = narrowUnitColumn(
    natural,
    sum(natural.map(column => column.width)) +
      gapsWidth -
      tableWidth * (1 - DESCRIPTION_MIN_SHARE),
    Math.ceil(
      Math.max(
        measure(labels.unit, "header"),
        ...unitWords.map(word =>
          Math.min(measure(word, "cell"), tableWidth * UNIT_WORD_MAX_SHARE)
        )
      )
    ) +
      1 +
      CELL_PADDING
  );
  const descriptionRoom =
    tableWidth - sum(measured.map(column => column.width)) - gapsWidth;
  // A line too wide for the room wraps however the spare room is shared, so
  // only the lines that can fit claim any.
  const descriptionWidth =
    max(
      rows
        .flatMap(row => row.description.split("\n"))
        .map(line => Math.ceil(measure(line, "cell")) + 1 + CELL_PADDING)
        .filter(width => width <= descriptionRoom)
    ) ?? 0;
  const freeWidth =
    descriptionRoom -
    Math.max(tableWidth * DESCRIPTION_MIN_SHARE, descriptionWidth);
  const spareWidth = clamp(
    freeWidth / Math.max(1, measured.length),
    0,
    COLUMN_SPARE_WIDTH
  );
  const laidOut = measured.map(column => ({
    ...column,
    width: column.width + spareWidth
  }));

  return {
    columns: laidOut,
    // What the figures and the gaps beside them take of the table.
    figuresWidth: sum(laidOut.map(column => column.width)) + gapsWidth,
    descriptionMinShare: DESCRIPTION_MIN_SHARE
  };
}
