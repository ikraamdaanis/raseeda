import { FONT_COVERAGE } from "~/consts/font-coverage";
import type { InvoiceFontCategory } from "~/consts/invoice-fonts";
import {
  getInvoiceFontDefinition,
  INVOICE_FONTS
} from "~/consts/invoice-fonts";
import type { InvoiceFont } from "~/types";

const rangesByFont = new Map<InvoiceFont, [number, number][]>();

function getRanges(font: InvoiceFont): [number, number][] {
  const cached = rangesByFont.get(font);

  if (cached) return cached;

  const ranges = FONT_COVERAGE[font]
    .split(",")
    .map((part): [number, number] => {
      const [start, end = start] = part.split("-");

      return [parseInt(start, 16), parseInt(end, 16)];
    });

  rangesByFont.set(font, ranges);

  return ranges;
}

function coversCodePoint(ranges: [number, number][], codePoint: number) {
  let low = 0;
  let high = ranges.length - 1;

  while (low <= high) {
    const middle = (low + high) >> 1;
    const [start, end] = ranges[middle];

    if (codePoint < start) high = middle - 1;
    else if (codePoint > end) low = middle + 1;
    else return true;
  }

  return false;
}

// Whether the invoice font draws every character of the text, in the PDF and
// on the page alike. Both use the same font files' coverage (generated into
// consts/font-coverage.ts), so they always agree.
export function fontHasCharacters(font: InvoiceFont, text: string): boolean {
  const ranges = getRanges(font);

  for (const character of text) {
    const codePoint = character.codePointAt(0);

    if (codePoint === undefined || !coversCodePoint(ranges, codePoint)) {
      return false;
    }
  }

  return true;
}

// Line breaks and tabs print as space, so no font needs a glyph for them.
const LAYOUT_CHARACTERS = new Set(["\n", "\r", "\t"]);

// The characters of the text the invoice font has no glyph for, each once, in
// the order they first appear. Left to itself react-pdf prints these as junk,
// so the PDF sets them in another invoice font (`getFallbackFonts`); the page
// shows them in a system font.
function getUndrawableCharacters(font: InvoiceFont, text: string): string[] {
  const ranges = getRanges(font);
  const missing = new Set<string>();

  for (const character of text) {
    if (LAYOUT_CHARACTERS.has(character)) continue;

    const codePoint = character.codePointAt(0);

    if (codePoint !== undefined && !coversCodePoint(ranges, codePoint)) {
      missing.add(character);
    }
  }

  return [...missing];
}

// The fonts tried first for what a font of each kind can't draw: the widest of
// its own kind, so Cyrillic in a serif stays serif. Every other invoice font
// follows, in the picker's order.
const FIRST_FALLBACKS: Record<InvoiceFontCategory, InvoiceFont[]> = {
  "sans-serif": ["inter"],
  serif: ["lora", "inter"],
  monospace: ["jetbrains-mono", "inter"]
};

function getFallbackOrder(font: InvoiceFont): InvoiceFont[] {
  const first = FIRST_FALLBACKS[getInvoiceFontDefinition(font).category];
  const rest = INVOICE_FONTS.map(definition => definition.id);

  return [...new Set([...first, ...rest])].filter(id => id !== font);
}

// The invoice fonts the PDF sets the text's characters in where its own font
// has no glyph for them (issue #318), in the order they're tried: each one
// draws a character none before it does. Empty when the font draws it all,
// or when no invoice font draws what's missing.
export function getFallbackFonts(font: InvoiceFont, text: string) {
  let missing = getUndrawableCharacters(font, text);
  const fallbacks: InvoiceFont[] = [];

  for (const fallback of getFallbackOrder(font)) {
    if (missing.length === 0) break;

    const left = missing.filter(
      character => !fontHasCharacters(fallback, character)
    );

    if (left.length < missing.length) fallbacks.push(fallback);

    missing = left;
  }

  return fallbacks;
}

// What the invoice's font can't print of its text, split into the characters
// another invoice font draws and those none does (emoji, scripts no invoice
// font has), the fonts the PDF sets the first in (`fallbacks`), and the fonts
// that draw every one of them, in the order the font picker lists them. Null
// when the font draws it all.
export function getFontCoverageGaps(
  font: InvoiceFont,
  text: string
): {
  characters: string[];
  unprintable: string[];
  fallbacks: InvoiceFont[];
  fonts: InvoiceFont[];
} | null {
  const missing = getUndrawableCharacters(font, text);

  if (missing.length === 0) return null;

  const others = INVOICE_FONTS.map(definition => definition.id).filter(
    id => id !== font
  );
  const unprintable = missing.filter(character =>
    others.every(id => !fontHasCharacters(id, character))
  );
  const characters = missing.filter(
    character => !unprintable.includes(character)
  );

  return {
    characters,
    unprintable,
    fallbacks: getFallbackFonts(font, characters.join("")),
    fonts:
      characters.length === 0
        ? []
        : others.filter(id => fontHasCharacters(id, characters.join("")))
  };
}
