import type { Style } from "@react-pdf/types";
import { measurePdfText } from "~/utils/measure-pdf-text";
import { breakBeforeCurrency } from "~/utils/pdf-money-breaks";

const SOFT_HYPHEN = "\u00ad";

// Where a browser lets a line end inside a word: after a hyphen between
// letters ("PROJECT-ALPHA", not "INV-0043" or "-CHF") and after a slash a
// letter follows ("example.com/pay", not "01/12/2026").
const PAGE_BREAK_POINT = /(?<=[\p{L}\p{N}]-)(?=\p{L})|(?<=\/)(?=\p{L})/u;

// An amount of money: digits in groups or with decimals ("12,345.00",
// "98 765,43", "1'234.50"), with or without a sign and a currency either
// side. Its spaces are no-break spaces, so it reaches here as one word.
const FIGURE =
  /^[^\d\s]{0,6}\u00a0?[-+]?\d+(?:[.,'\u2019\u00a0]\d+)+(?:\u00a0?[^\d\s]{0,6})?$/u;

// react-pdf draws a hyphen wherever a line ends between two parts of a word,
// but none at an empty part. That rests on `getNodes` in @react-pdf/textkit
// (read at 7.0.1): a part that trims to "" becomes glue, a space with no
// width and no penalty, which a line may end at for free, so the line
// breaker always takes it over the hyphenation point it puts beside it. The
// tests in components/pdf/invoice-pdf-line-breaks.test.ts fail if a version
// of textkit stops doing so.
function joinWithoutHyphen(parts: string[]) {
  return parts.flatMap((part, index) => (index === 0 ? [part] : ["", part]));
}

// Where a word of the PDF's text may end a line, so its lines end where the
// editor's page ends them (issue #300): between words, never by hyphenating
// one, since react-pdf's own patterns are English and split links, numbers
// and names alike. A word keeps the soft hyphens typed into it. As on the
// page (`wrap-anywhere`), a stretch of letters with nowhere to break (a web
// address, an IBAN typed without spaces) may break between any two
// characters only when it is wider than its column, which `isTooWide` says;
// any other moves to the next line whole. A figure is never cut in two: one
// too wide for its column only parts from its currency.
export function breakWord(
  word: string,
  isTooWide: (stretch: string) => boolean
): string[] {
  // react-pdf hands a run of spaces over as a word too. Left as one, it
  // reads the word before it as the start of a hyphenated one and draws a
  // hyphen where a line ends there; each space on its own is a plain space.
  if (word.trim() === "") return Array.from(word);
  if (word.includes(SOFT_HYPHEN)) return word.split(SOFT_HYPHEN);

  return joinWithoutHyphen(
    word.split(PAGE_BREAK_POINT).flatMap(stretch => {
      if (!isTooWide(stretch)) return [stretch];
      if (FIGURE.test(stretch)) return breakBeforeCurrency(stretch);

      return joinWithoutHyphen(Array.from(stretch));
    })
  );
}

// The hyphenation callback of all the PDF's text that isn't told its
// column's width: no word is too wide.
export function breakWhereThePageDoes(word: string): string[] {
  return breakWord(word, () => false);
}

// The hyphenation callback of text in `style` set in a column `columnWidth`
// points wide.
export function breakToFit(style: Style, columnWidth: number) {
  return (word: string) =>
    breakWord(
      word,
      stretch =>
        measurePdfText(
          style.textTransform === "uppercase" ? stretch.toUpperCase() : stretch,
          style
        ) > columnWidth
    );
}
