import { Font } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/types";
import { getInvoiceFontDefinition } from "~/consts/invoice-fonts";
import { FALLBACK_EM_PER_CHARACTER } from "~/consts/text-measurement";
import type { InvoiceTheme } from "~/types";
import { getFallbackFonts } from "~/utils/font-coverage";
import { splitByFont } from "~/utils/pdf-fallback-fonts";

const PDF_FONT_WEIGHTS = [400, 500, 600, 700];

// react-pdf loads a font as it lays the page out, which is too late to size a
// column by its text. Loading the invoice's font first lets measurePdfText use
// its real metrics, and so with the fonts that draw what of `text` it can't.
export async function loadInvoicePdfFonts(theme: InvoiceTheme, text = "") {
  const fonts = [theme.font, ...getFallbackFonts(theme.font, text)];

  await Promise.all(
    fonts.flatMap(font =>
      PDF_FONT_WEIGHTS.map(fontWeight =>
        Font.load({
          fontFamily: getInvoiceFontDefinition(font).pdfFamily,
          fontWeight
        })
      )
    )
  );
}

// How wide a line of text sets in points, in a style from pdfRoleStyle. What
// the style's font can't draw is measured in the font that prints it.
export function measurePdfText(text: string, style: Style) {
  const characters = Array.from(text).length;
  const letterSpacing = Number(style.letterSpacing ?? 0) * characters;
  const stretches = splitByFont(style, text).map(stretch =>
    measureStretch(stretch.text, { ...style, fontFamily: stretch.fontFamily })
  );

  return stretches.reduce((sum, width) => sum + width, 0) + letterSpacing;
}

// A stretch of text in one font, without its letter spacing.
function measureStretch(text: string, style: Style) {
  const fontSize = Number(style.fontSize ?? 12);
  const font =
    typeof style.fontFamily === "string" &&
    Font.getRegisteredFontFamilies().includes(style.fontFamily)
      ? Font.getFont({
          fontFamily: style.fontFamily,
          fontWeight: Number(style.fontWeight ?? 400)
        }).data
      : null;

  const fallback =
    Array.from(text).length * FALLBACK_EM_PER_CHARACTER * fontSize;

  if (!font) return fallback;

  // A font fontkit can't read lays out with the guess rather than failing the
  // PDF.
  try {
    return (font.layout(text).advanceWidth / font.unitsPerEm) * fontSize;
  } catch {
    return fallback;
  }
}
