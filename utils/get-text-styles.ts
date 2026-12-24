import type { TextSettings } from "~/types";
import { getFontWeight } from "~/utils/get-font-weight";

export function getTextStyles({
  settings,
  remove = []
}: {
  settings: Partial<TextSettings>;
  remove?: (keyof TextSettings)[];
}) {
  const styles: Record<string, string | number | undefined> = {
    color: settings.color,
    fontSize: `${settings.size}px`,
    fontWeight: getFontWeight(settings.weight ?? "Normal"),
    textAlign: settings.align,
    fontFamily: settings.fontFamily,
    fontVariantNumeric: settings.fontFamily?.includes("mono")
      ? "tabular-nums"
      : undefined,
    letterSpacing: settings.letterSpacing || undefined,
    textTransform: settings.uppercase ? "uppercase" : undefined
  };

  if (remove.includes("color")) {
    delete styles.color;
  }

  if (remove.includes("size")) {
    delete styles.fontSize;
  }

  if (remove.includes("weight")) {
    delete styles.fontWeight;
  }

  if (remove.includes("align")) {
    delete styles.textAlign;
  }

  return styles;
}
