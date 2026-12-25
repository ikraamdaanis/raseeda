import type { Style } from "@react-pdf/types";
import {
  getInvoiceFontDefinition,
  INVOICE_FONTS
} from "~/consts/invoice-fonts";
import type { InvoiceFont } from "~/types";
import { fontHasCharacters, getFallbackFonts } from "~/utils/font-coverage";

function findFont(pdfFamily: unknown): InvoiceFont | null {
  return (
    INVOICE_FONTS.find(definition => definition.pdfFamily === pdfFamily)?.id ??
    null
  );
}

// The invoice fonts a text in `style` sets in: the style's own, then those
// that draw what it can't. A style in caps is asked about its capitals too.
function getTextFonts(style: Style, text: string): InvoiceFont[] {
  const font = findFont(style.fontFamily);

  if (!font) return [];

  const printed =
    style.textTransform === "uppercase" ? text + text.toUpperCase() : text;

  return [font, ...getFallbackFonts(font, printed)];
}

// The style a text prints in. react-pdf draws a character its font has no
// glyph for as junk (issue #318: "Москва" in Schibsted Grotesk printed
// "\u001c>A:20"), unless the style names more families, which it then tries
// in turn for each character. So a text with such characters also names the
// fonts that draw them; any other keeps its one family, and loads no more.
export function withFallbackFonts(style: Style, text: string): Style {
  const fonts = getTextFonts(style, text);

  if (fonts.length < 2) return style;

  return {
    ...style,
    fontFamily: fonts.map(font => getInvoiceFontDefinition(font).pdfFamily)
  };
}

// The text in stretches, each with the family that draws it: the first of
// the style's fonts with a glyph for the character, as react-pdf picks.
export function splitByFont(
  style: Style,
  text: string
): { text: string; fontFamily: Style["fontFamily"] }[] {
  const fonts = getTextFonts(style, text);

  if (fonts.length < 2) return [{ text, fontFamily: style.fontFamily }];

  const stretches: { text: string; font: InvoiceFont }[] = [];

  for (const character of text) {
    const font =
      fonts.find(candidate => fontHasCharacters(candidate, character)) ??
      fonts[0];
    const last = stretches.at(-1);

    if (last?.font === font) last.text += character;
    else stretches.push({ text: character, font });
  }

  return stretches.map(stretch => ({
    text: stretch.text,
    fontFamily: getInvoiceFontDefinition(stretch.font).pdfFamily
  }));
}
