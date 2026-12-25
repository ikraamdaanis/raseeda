import { describe, expect, it } from "vitest";
import { INVOICE_FONTS } from "~/consts/invoice-fonts";
import {
  fontHasCharacters,
  getFallbackFonts,
  getFontCoverageGaps
} from "~/utils/font-coverage";

// Polish, Czech, Turkish, Romanian, Hungarian, German and the Nordic letters.
const LATIN_EXTENDED =
  "ŁłŹźŻżĄąĘęŃńŚśĆćŘřČčŠšŽžĎďŤťŇňŮůĞğİıŞşȘșȚțĂăÂâÎîŐőŰűẞßÆæØøÅå";

describe("fontHasCharacters", () => {
  it("covers Latin Extended letters in every invoice font", () => {
    for (const font of INVOICE_FONTS) {
      expect(fontHasCharacters(font.id, LATIN_EXTENDED)).toBe(true);
    }
  });

  it("covers Vietnamese, Cyrillic and Greek where the family has them", () => {
    expect(fontHasCharacters("inter", "Nguyễn Привет Ωμέγα")).toBe(true);
    expect(fontHasCharacters("lora", "Nguyễn Привет")).toBe(true);
    expect(fontHasCharacters("lora", "Ωμέγα")).toBe(false);
    expect(fontHasCharacters("dm-sans", "Nguyễn")).toBe(false);
  });

  it("knows which currency symbols each font draws", () => {
    expect(fontHasCharacters("inter", "₹")).toBe(true);
    expect(fontHasCharacters("lora", "₹")).toBe(false);
    expect(fontHasCharacters("geist", "⃁")).toBe(false);
  });

  it("never claims the narrow no-break space, which no invoice font has", () => {
    for (const font of INVOICE_FONTS) {
      expect(fontHasCharacters(font.id, " ")).toBe(false);
      expect(fontHasCharacters(font.id, " ’")).toBe(true);
    }
  });

  it("covers an empty string", () => {
    expect(fontHasCharacters("inter", "")).toBe(true);
  });
});

describe("getFontCoverageGaps", () => {
  it("is null when the font draws everything, line breaks included", () => {
    expect(
      getFontCoverageGaps("schibsted-grotesk", "Café Zoë\n\tŁódź")
    ).toBeNull();
  });

  it("names Greek and Cyrillic a default invoice can't print, and the fonts that can", () => {
    expect(getFontCoverageGaps("schibsted-grotesk", "Αθήνα / Москва")).toEqual({
      characters: ["Α", "θ", "ή", "ν", "α", "М", "о", "с", "к", "в", "а"],
      unprintable: [],
      fallbacks: ["inter"],
      fonts: ["inter", "ibm-plex-sans", "jetbrains-mono"]
    });
  });

  it("sets apart what no invoice font draws", () => {
    expect(getFontCoverageGaps("inter", "株式会社 🚀 Москва")).toEqual({
      characters: [],
      unprintable: ["株", "式", "会", "社", "🚀"],
      fallbacks: [],
      fonts: []
    });
  });
});

describe("getFallbackFonts", () => {
  it("is empty when the font draws the text", () => {
    expect(getFallbackFonts("schibsted-grotesk", "Café Zoë")).toEqual([]);
    expect(getFallbackFonts("inter", "Москва Αθήνα")).toEqual([]);
  });

  it("keeps to the font's own kind where one of it has the script", () => {
    expect(getFallbackFonts("schibsted-grotesk", "Москва Αθήνα")).toEqual([
      "inter"
    ]);
    expect(getFallbackFonts("libre-baskerville", "Москва")).toEqual(["lora"]);
    expect(getFallbackFonts("geist-mono", "Αθήνα")).toEqual(["jetbrains-mono"]);
  });

  it("adds a font only for what none before it draws", () => {
    expect(getFallbackFonts("libre-baskerville", "Москва Αθήνα")).toEqual([
      "lora",
      "inter"
    ]);
  });

  it("is empty for what no invoice font draws", () => {
    expect(getFallbackFonts("inter", "株式会社 🚀")).toEqual([]);
  });
});
