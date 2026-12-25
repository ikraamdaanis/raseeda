import { describe, expect, it } from "vitest";
import { breakWhereThePageDoes } from "~/utils/pdf-line-breaks";

// An empty part is a place a line may end with no hyphen drawn; two parts
// side by side would be joined by one.
function breakPoints(word: string) {
  const parts = breakWhereThePageDoes(word);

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
    expect(breakWhereThePageDoes("DE89370400440532013000")).not.toContain("-");
  });

  it("lets a web address end a line after a slash", () => {
    expect(breakPoints("https://example.com/pay/now")).toEqual([
      "https://",
      "example.com/",
      "pay/",
      "now"
    ]);
  });

  it("lets a stretch too long for a column break anywhere, with no hyphen", () => {
    expect(breakPoints("abcdefghijklmnopqrstuvwxyz")).toEqual(
      Array.from("abcdefghijklmnopqrstuvwxyz")
    );
    expect(
      breakPoints("accounts.receivable@juniper-studio.example").join("")
    ).toBe("accounts.receivable@juniper-studio.example");
  });

  it("keeps a soft hyphen typed into a word as its only break", () => {
    expect(breakWhereThePageDoes("Beratungs\u00adleistungen")).toEqual([
      "Beratungs",
      "leistungen"
    ]);
  });
});
