import { describe, expect, it } from "vitest";
import { breakWhereThePageDoes, breakWord } from "~/utils/pdf-line-breaks";

// An empty part is a place a line may end with no hyphen drawn; two parts
// side by side would be joined by one.
function breakPoints(word: string, isTooWide = (_stretch: string) => false) {
  const parts = breakWord(word, isTooWide);

  expect(parts.join("")).toBe(word);
  expect(
    parts.some((part, index) => part !== "" && (parts[index + 1] ?? "") !== "")
  ).toBe(false);

  return parts.filter(part => part !== "");
}

describe("breakWhereThePageDoes", () => {
  it("keeps a word whole, so it's never hyphenated", () => {
    expect(breakWhereThePageDoes("modernisation")).toEqual(["modernisation"]);
    expect(breakWhereThePageDoes("November")).toEqual(["November"]);
    expect(breakWhereThePageDoes("Umsatzsteuer")).toEqual(["Umsatzsteuer"]);
  });

  it("lets a line end after a hyphen between letters, as a browser does", () => {
    expect(breakPoints("PROJECT-ALPHA-000123")).toEqual([
      "PROJECT-",
      "ALPHA-000123"
    ]);
    expect(breakPoints("well-known")).toEqual(["well-", "known"]);
  });

  it("keeps numbers, dates and amounts whole", () => {
    expect(breakWhereThePageDoes("INV-0043")).toEqual(["INV-0043"]);
    expect(breakWhereThePageDoes("2026-12-01")).toEqual(["2026-12-01"]);
    expect(breakWhereThePageDoes("01/12/2026")).toEqual(["01/12/2026"]);
    expect(breakWhereThePageDoes("12-34-56")).toEqual(["12-34-56"]);
    expect(breakWhereThePageDoes("-CHF")).toEqual(["-CHF"]);
    expect(breakWhereThePageDoes("-$1,250.00")).toEqual(["-$1,250.00"]);
    expect(breakWhereThePageDoes("DE89370400440532013000")).toEqual([
      "DE89370400440532013000"
    ]);
  });

  it("lets a web address end a line after a slash", () => {
    expect(breakPoints("https://example.com/pay/now")).toEqual([
      "https://",
      "example.com/",
      "pay/",
      "now"
    ]);
  });

  it("keeps a long word whole, to move to the next line", () => {
    expect(breakWhereThePageDoes("Kleinunternehmerregelung")).toEqual([
      "Kleinunternehmerregelung"
    ]);
    expect(
      breakWhereThePageDoes("accounts.receivable@juniper-studio.example")
    ).toEqual(["accounts.receivable@juniper-", "", "studio.example"]);
  });

  it("keeps a soft hyphen typed into a word as its only break", () => {
    expect(breakWhereThePageDoes("Beratungs\u00adleistungen")).toEqual([
      "Beratungs",
      "leistungen"
    ]);
  });

  it("hands a run of spaces back a space at a time", () => {
    expect(breakWhereThePageDoes(" ")).toEqual([" "]);
    expect(breakWhereThePageDoes("   ")).toEqual([" ", " ", " "]);
  });
});

describe("breakWord", () => {
  function isOverTenLetters(stretch: string) {
    return stretch.length > 10;
  }

  it("lets a stretch wider than its column break anywhere, with no hyphen", () => {
    expect(breakPoints("WWWWWWWWWWWW", isOverTenLetters)).toEqual(
      Array.from("WWWWWWWWWWWW")
    );
  });

  it("breaks only the stretches that are too wide", () => {
    expect(breakPoints("PROJECT-ALPHANUMERICAL", isOverTenLetters)).toEqual([
      "PROJECT-",
      ...Array.from("ALPHANUMERICAL")
    ]);
  });

  it("never cuts a figure in two, however wide", () => {
    for (const figure of [
      "12,345,678,901.00",
      "-$12,345,678,901.00",
      "1\u2019234\u2019567.50",
      "108\u00a0528\u00a0000\u00a0012\u00a0117,00"
    ]) {
      expect(breakWord(figure, () => true)).toEqual([figure]);
    }
  });

  // The no-break space between the two becomes a plain one, where a line
  // ends with no hyphen.
  it("parts a figure too wide for its column from its currency", () => {
    expect(
      breakWord(
        "108\u00a0528\u00a0000\u00a0012\u00a0117,00\u00a0€",
        () => true
      ).filter(part => part !== "")
    ).toEqual(["108\u00a0528\u00a0000\u00a0012\u00a0117,00", " ", "€"]);
    expect(
      breakWord("IDR\u00a012,345,678,901.00", () => true).filter(
        part => part !== ""
      )
    ).toEqual(["IDR", " ", "12,345,678,901.00"]);
  });

  it("breaks a long run of digits and letters that is no figure", () => {
    expect(breakPoints("DE89370400440532013000", () => true)).toEqual(
      Array.from("DE89370400440532013000")
    );
  });
});
