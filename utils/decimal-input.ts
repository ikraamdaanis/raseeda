import { placeMarker } from "~/consts/currencies";
import type { InvoiceNumberFormat, MoneyFormat } from "~/types";
import {
  formatPlainNumber,
  getDecimalSeparator,
  roundToDecimals
} from "~/utils/format-number";

// Reads a typed figure in the invoice's number format as a plain decimal with
// a dot: the format's decimal separator is the decimal point, and its
// grouping separator is dropped, so on a 1.234,56 invoice "12,50" reads
// "12.50" and "1.250" reads "1250". On a 1,234.56 invoice that's a comma
// dropped, as always. Spaces, apostrophes and anything else are left for the
// caller to strip.
function toPlainDecimal(
  value: string,
  numberFormat: InvoiceNumberFormat
): string {
  return getDecimalSeparator(numberFormat) === ","
    ? value.replace(/\./g, "").replace(/,/g, ".")
    : value.replace(/,/g, "");
}

// iOS's decimal keypad offers the separator of the phone's own region, not the
// invoice's (WebKit bug 247242): a phone set to Germany types "12,50" on a
// 1,234.56 invoice, one set to the US "12.50" on a 1.234,56 one. A figure with
// only the other separator in it reads that separator as the decimal point:
// nobody types thousands into a phone field, and a focused field shows its
// figure ungrouped.
export function readKeypadDecimal(
  text: string,
  numberFormat: InvoiceNumberFormat
) {
  const isDecimalComma = getDecimalSeparator(numberFormat) === ",";

  if (isDecimalComma) {
    return text.includes(",") ? text : text.replace(".", ",");
  }

  return text.includes(".") ? text : text.replace(",", ".");
}

// The most decimal places a figure is given, however small it is.
const MAX_DECIMALS = 18;

// The decimal places a figure keeps when the zeros that lead a figure under 1
// don't count towards them, so a small one keeps as many digits that say
// something as a large one: with six, "0.0000393" may have ten.
export function getSignificantDecimals(plain: string, decimals: number) {
  const [whole, fraction = ""] = plain.replace("-", "").split(".");

  if (Number(whole) !== 0) return decimals;

  return Math.min(
    decimals + (fraction.length - fraction.replace(/^0+/, "").length),
    MAX_DECIMALS
  );
}

// Coerce raw input into a decimal draft string: read it in the invoice's
// number format, drop everything that is not a digit or a dot (this also
// strips any currency symbol), keep only the first dot, cap at the currency's
// decimal places, and remove leading zeros. A minus typed before the figure
// stays, so a credit keeps its sign while it's edited. A currency with no
// decimals ends the figure at its decimal separator and keeps the separator,
// so "10.5" on a yen invoice reads 10, never 105, typed key by key or pasted:
// the draft stays "10." and each digit typed after it is dropped again. With
// `significant`, the decimal places are counted as `getSignificantDecimals`
// counts them.
export function normalizeDecimalInput(
  value: string,
  format: {
    numberFormat: InvoiceNumberFormat;
    decimals: number;
    significant?: boolean;
  }
): string {
  const plain = toPlainDecimal(value, format.numberFormat);
  const firstDigit = plain.search(/[0-9.]/);
  const isNegative = plain
    .slice(0, firstDigit === -1 ? plain.length : firstDigit)
    .includes("-");
  let numericValue = plain.replace(/[^0-9.]/g, "");
  const firstDot = numericValue.indexOf(".");

  if (firstDot !== -1) {
    const wholePart = numericValue.slice(0, firstDot);
    const fraction = numericValue.slice(firstDot + 1).replace(/\./g, "");
    const decimalPart = fraction.slice(
      0,
      format.significant
        ? getSignificantDecimals(`${wholePart}.${fraction}`, format.decimals)
        : format.decimals
    );

    numericValue = `${wholePart}.${decimalPart}`;
  }

  if (
    numericValue.length > 1 &&
    numericValue.startsWith("0") &&
    !numericValue.startsWith("0.")
  ) {
    numericValue = numericValue.replace(/^0+/, "");
  }

  return isNegative ? `-${numericValue}` : numericValue;
}

// An in-progress draft like "", "." or "-" has no numeric value yet, so it
// commits as 0, and so does "-0", rather than a negative zero.
export function parseDecimalDraft(draft: string): number {
  const number = Number(draft);

  return Number.isNaN(number) || number === 0 ? 0 : number;
}

// A draft as its field shows it, with the currency on its side and the
// invoice's decimal separator: "-£150", "12,5 €", the sign first, as the
// figure reads at rest.
export function formatDecimalDraft(draft: string, money: MoneyFormat) {
  const isNegative = draft.startsWith("-");
  // A zero-decimal invoice's stored amount can still have a fraction (a price
  // set before the currency changed to yen), which it prints whole. A draft
  // that ends at its separator is one being typed, and keeps it.
  const shown =
    money.decimals === 0 && /\.\d/.test(draft)
      ? String(roundToDecimals(Math.abs(Number(draft)) || 0, 0))
      : isNegative
        ? draft.slice(1)
        : draft;

  return placeMarker({
    sign: isNegative ? "-" : "",
    figure: formatPlainNumber(shown, money.numberFormat),
    marker: money.marker,
    position: money.position
  });
}
