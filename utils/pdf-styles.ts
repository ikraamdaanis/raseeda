import type { Style } from "@react-pdf/types";
import type {
  InvoicePaperSize,
  InvoiceTheme,
  TextRole,
  TextSettings
} from "~/types";
import { getFontWeight } from "~/utils/get-font-weight";
import { getRoleSettings } from "~/utils/get-role-settings";
import { scaleFontSize } from "~/utils/scale-font-size";

// Each paper size's page, in points, and the margin round it.
export const PDF_PAGE_SIZES: Record<
  InvoicePaperSize,
  { width: number; height: number }
> = {
  A4: { width: 595.28, height: 841.89 },
  Letter: { width: 612, height: 792 }
};
export const PDF_PAGE_PADDING = 40;

// CSS pixels in a point: the canvas draws the page at the PDF's size.
export const PX_PER_PT = 96 / 72;

// Line height shared by section labels, address lines and detail rows, the
// PDF twin of the editor's leading-paper-row, so the details column lands on
// the same lines as the address beside it.
export const PDF_ROW_LINE_HEIGHT = 1.5;

// The room a section heading needs under it on its page, about two lines of
// body text, so a heading never prints alone at a page's foot.
export const PDF_HEADING_PRESENCE_AHEAD = 30;

/**
 * Convert TextSettings to a PDF-compatible style object.
 * Handles font size scaling and weight mapping internally.
 */
function pdfStyle(settings: Partial<TextSettings>, overrides?: Style): Style {
  const fontSize = scaleFontSize(settings.size ?? 0);
  const base: Style = {
    textAlign: settings.align,
    fontSize,
    fontWeight: getFontWeight(settings.weight ?? "Normal"),
    color: settings.color,
    fontFamily: settings.pdfFontFamily ?? settings.fontFamily,
    letterSpacing: settings.letterSpacing?.endsWith("em")
      ? parseFloat(settings.letterSpacing) * fontSize
      : settings.letterSpacing,
    textTransform: settings.uppercase ? "uppercase" : undefined
  };

  return overrides ? { ...base, ...overrides } : base;
}

/**
 * Resolve a text role to a PDF style, applying the theme-derived settings.
 * Mirrors getRoleSettings + getTextStyles on the canvas side.
 */
export function pdfRoleStyle(
  theme: InvoiceTheme,
  role: TextRole,
  overrides?: Style
): Style {
  return pdfStyle(getRoleSettings(theme, role), overrides);
}
