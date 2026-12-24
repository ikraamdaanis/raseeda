import {
  getAvailableFontWeights,
  getInvoiceFontDefinition
} from "~/consts/invoice-fonts";
import { LAYOUTS } from "~/consts/invoice-layouts";
import type { InvoiceTheme, TextRole, TextSettings } from "~/types";
import type { FontWeight } from "~/utils/get-font-weight";
import { getMutedColour } from "~/utils/muted-colour";

const WEIGHT_STEPS: FontWeight[] = ["Normal", "Medium", "Semibold", "Bold"];

const ROLE_WEIGHT_OFFSET: Record<FontWeight, number> = {
  Normal: 0,
  Medium: 1,
  Semibold: 2,
  Bold: 3
};

// Proportional type scale. Medium reproduces the original per-field sizes;
// small and large scale every role together so the hierarchy stays intact.
const SIZE_FACTOR: Record<InvoiceTheme["size"], number> = {
  small: 0.875,
  medium: 1,
  large: 1.15
};

// Small capitals are set wider apart, whatever the font's own tracking.
const CAPS_LETTER_SPACING = "0.08em";

function resolveRoleWeight(
  theme: InvoiceTheme,
  roleWeight: TextSettings["weight"]
): TextSettings["weight"] {
  const themeIndex = WEIGHT_STEPS.indexOf(theme.fontWeight);
  const targetIndex = themeIndex + ROLE_WEIGHT_OFFSET[roleWeight];

  return WEIGHT_STEPS[Math.min(targetIndex, WEIGHT_STEPS.length - 1)];
}

/**
 * Derive the concrete text styling for a role from the invoice's theme: the
 * role's baseline in the theme's layout, in the theme's font, size, weight and
 * colours.
 * Returns a TextSettings so it drops straight into getTextStyles / pdfStyle.
 */
export function getRoleSettings(
  theme: InvoiceTheme,
  role: TextRole
): TextSettings {
  const base = LAYOUTS[theme.layout].roles[role];
  const font = getInvoiceFontDefinition(theme.font);
  const weight = resolveRoleWeight(theme, base.weight);
  const availableWeights = getAvailableFontWeights(theme.font);
  const resolvedWeight = availableWeights.includes(weight) ? weight : "Normal";

  return {
    align: base.align,
    size: String(Math.round(base.size * SIZE_FACTOR[theme.size])),
    weight: resolvedWeight,
    color: base.accent
      ? theme.accent
      : base.muted
        ? getMutedColour(theme.textColor)
        : theme.textColor,
    fontFamily: font.cssFamily,
    pdfFontFamily: font.pdfFamily,
    letterSpacing: base.caps ? CAPS_LETTER_SPACING : font.letterSpacing,
    uppercase: base.caps
  };
}
