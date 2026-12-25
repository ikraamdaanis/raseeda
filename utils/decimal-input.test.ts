import { describe, expect, it } from "vitest";
import type { MoneyFormat } from "~/types";
import {
  formatDecimalDraft,
  normalizeDecimalInput,
  parseDecimalDraft,
  readKeypadDecimal
} from "~/utils/decimal-input";

const COMMA_DOT = { numberFormat: "comma-dot", decimals: 2 } as const;
const DOT_COMMA = { numberFormat: "dot-comma", decimals: 2 } as const;
const SPACE_COMMA = { numberFormat: "space-comma", decimals: 2 } as const;

function money(marker: string, overrides: Partial<MoneyFormat> = {}) {
  return {
    marker,
    numberFormat: "comma-dot",
    position: "before",
    decimals: 2,
    ...overrides
  } satisfies MoneyFormat;
}

describe("normalizeDecimalInput", () => {
  it("keeps digits and the first dot, to two places", () => {
    expect(normalizeDecimalInput("1,250.505", COMMA_DOT)).toBe("1250.50");
    expect(normalizeDecimalInput("1.2.3", COMMA_DOT)).toBe("1.23");
    expect(normalizeDecimalInput("007", COMMA_DOT)).toBe("7");
  });

  it("keeps a minus typed before the figure, so a credit stays a credit", () => {
    expect(normalizeDecimalInput("-150", COMMA_DOT)).toBe("-150");
    expect(normalizeDecimalInput("-15", COMMA_DOT)).toBe("-15");
    expect(normalizeDecimalInput("-", COMMA_DOT)).toBe("-");
    expect(normalizeDecimalInput("-.5", COMMA_DOT)).toBe("-.5");
    expect(normalizeDecimalInput("--5", COMMA_DOT)).toBe("-5");
  });

  it("drops a minus typed after the figure has started", () => {
    expect(normalizeDecimalInput("15-", COMMA_DOT)).toBe("15");
    expect(normalizeDecimalInput("1-5", COMMA_DOT)).toBe("15");
  });
});

describe("parseDecimalDraft", () => {
  it("reads a draft with no figure yet as 0", () => {
    expect(parseDecimalDraft("")).toBe(0);
    expect(parseDecimalDraft(".")).toBe(0);
    expect(parseDecimalDraft("-")).toBe(0);
    expect(parseDecimalDraft("-.")).toBe(0);
    expect(Object.is(parseDecimalDraft("-0"), 0)).toBe(true);
  });

  it("reads a negative draft", () => {
    expect(parseDecimalDraft("-150")).toBe(-150);
    expect(parseDecimalDraft("-.5")).toBe(-0.5);
  });
});

describe("formatDecimalDraft", () => {
  it("puts the sign before the currency, as the figure reads at rest", () => {
    expect(formatDecimalDraft("-150", money("£"))).toBe("-£150");
    expect(formatDecimalDraft("150", money("£"))).toBe("£150");
  });

  it("reads back through normalizeDecimalInput once the currency's gone", () => {
    const shown = formatDecimalDraft("-150", money("Rs."));

    expect(normalizeDecimalInput(shown.replace("Rs.", ""), COMMA_DOT)).toBe(
      "-150"
    );
  });
});

describe("normalizeDecimalInput in the invoice's number format", () => {
  it("reads a comma as the decimal point on a 1.234,56 invoice", () => {
    expect(normalizeDecimalInput("12,50", DOT_COMMA)).toBe("12.50");
    expect(normalizeDecimalInput("1.250", DOT_COMMA)).toBe("1250");
    expect(normalizeDecimalInput("1.234,567", DOT_COMMA)).toBe("1234.56");
    expect(normalizeDecimalInput("-12,5", DOT_COMMA)).toBe("-12.5");
  });

  it("ignores spaces and dots on a 1 234,56 invoice", () => {
    expect(normalizeDecimalInput("12,50", SPACE_COMMA)).toBe("12.50");
    expect(normalizeDecimalInput("1 250,5", SPACE_COMMA)).toBe("1250.5");
    expect(normalizeDecimalInput("1\u00a0250", SPACE_COMMA)).toBe("1250");
    expect(normalizeDecimalInput("1.250", SPACE_COMMA)).toBe("1250");
  });

  it("ignores apostrophes and commas on a Swiss invoice", () => {
    const swiss = { numberFormat: "apostrophe-dot", decimals: 2 } as const;

    expect(normalizeDecimalInput("1’250.50", swiss)).toBe("1250.50");
    expect(normalizeDecimalInput("1'250", swiss)).toBe("1250");
  });

  it("reads the Indian format's commas as grouping", () => {
    const indian = { numberFormat: "indian", decimals: 2 } as const;

    expect(normalizeDecimalInput("12,34,567.89", indian)).toBe("1234567.89");
  });

  it("ends a zero-decimal figure at its decimal separator", () => {
    expect(
      normalizeDecimalInput("1,235.5", {
        numberFormat: "comma-dot",
        decimals: 0
      })
    ).toBe("1235.");
    expect(
      normalizeDecimalInput("10,5\u00a0¥", {
        numberFormat: "dot-comma",
        decimals: 0
      })
    ).toBe("10.");
    expect(
      normalizeDecimalInput("1.235", { numberFormat: "dot-comma", decimals: 0 })
    ).toBe("1235");
  });
});

// Types text into a field key by key, as `useNumberField` does: each key is
// added to what the field shows, and the draft is read back from that.
function typeInto(text: string, format: MoneyFormat) {
  let draft = "";

  for (const key of text) {
    draft = normalizeDecimalInput(
      `${formatDecimalDraft(draft, format).replace(format.marker, "")}${key}`,
      format
    );
  }

  return draft;
}

describe("a figure typed key by key (issue #278)", () => {
  it("reads the same as the figure pasted, on a zero-decimal currency", () => {
    const yen = money("¥", { decimals: 0 });
    const krona = money("kr", {
      decimals: 0,
      numberFormat: "dot-comma",
      position: "after"
    });

    expect(parseDecimalDraft(typeInto("1500.00", yen))).toBe(1500);
    expect(parseDecimalDraft(typeInto("10.5", yen))).toBe(10);
    expect(parseDecimalDraft(typeInto("-250.00", yen))).toBe(-250);
    expect(parseDecimalDraft(typeInto("1500,00", krona))).toBe(1500);
    expect(parseDecimalDraft(normalizeDecimalInput("1500.00", yen))).toBe(1500);
    expect(formatDecimalDraft(typeInto("1500.", yen), yen)).toBe("¥1500.");
    expect(formatDecimalDraft(typeInto("1500,", krona), krona)).toBe(
      "1500,\u00a0kr"
    );
  });

  it("still takes two decimals where the currency has them", () => {
    expect(typeInto("1500.005", money("$"))).toBe("1500.00");
  });
});

describe("a figure whose leading zeros don't count (issue #281)", () => {
  const RATE = {
    numberFormat: "comma-dot",
    decimals: 6,
    significant: true
  } as const;

  it("keeps six digits after the zeros a figure under 1 starts with", () => {
    expect(normalizeDecimalInput("0.0000393", RATE)).toBe("0.0000393");
    expect(normalizeDecimalInput("0.0000004", RATE)).toBe("0.0000004");
    expect(normalizeDecimalInput(".000039312345", RATE)).toBe(".0000393123");
    expect(normalizeDecimalInput("0.0000", RATE)).toBe("0.0000");
    expect(
      normalizeDecimalInput("0,0000393", { ...RATE, numberFormat: "dot-comma" })
    ).toBe("0.0000393");
  });

  it("keeps six decimals from 1 up", () => {
    expect(normalizeDecimalInput("1.28751234", RATE)).toBe("1.287512");
    expect(normalizeDecimalInput("191.0000393", RATE)).toBe("191.000039");
  });

  it("stops somewhere", () => {
    expect(normalizeDecimalInput(`0.${"0".repeat(30)}1`, RATE)).toBe(
      `0.${"0".repeat(18)}`
    );
  });
});

describe("formatDecimalDraft in the invoice's format", () => {
  it("shows a zero-decimal draft as the whole figure it prints as", () => {
    const yen = money("¥", { decimals: 0 });

    expect(formatDecimalDraft("10.5", yen)).toBe("¥11");
    expect(formatDecimalDraft("-10.5", yen)).toBe("-¥11");
    expect(formatDecimalDraft("1234", yen)).toBe("¥1234");
    expect(formatDecimalDraft("-", yen)).toBe("-¥");
    expect(
      normalizeDecimalInput(formatDecimalDraft("10.5", yen), {
        numberFormat: "comma-dot",
        decimals: 0
      })
    ).toBe("11");
  });

  it("shows the invoice's decimal separator and puts the currency after", () => {
    expect(
      formatDecimalDraft(
        "12.5",
        money("€", { numberFormat: "dot-comma", position: "after" })
      )
    ).toBe("12,5\u00a0€");
    expect(
      formatDecimalDraft(
        "-12.5",
        money("€", { numberFormat: "dot-comma", position: "after" })
      )
    ).toBe("-12,5\u00a0€");
  });

  it("reads back through normalizeDecimalInput once the currency's gone", () => {
    const shown = formatDecimalDraft(
      "12.5",
      money("zł", { numberFormat: "space-comma", position: "after" })
    );

    expect(normalizeDecimalInput(shown.replace("zł", ""), SPACE_COMMA)).toBe(
      "12.5"
    );
  });
});

describe("readKeypadDecimal", () => {
  it("reads a keypad's dot as the decimal comma on a 1.234,56 invoice", () => {
    expect(readKeypadDecimal("12.5", "dot-comma")).toBe("12,5");
    expect(readKeypadDecimal("12,5", "dot-comma")).toBe("12,5");
  });

  it("reads a keypad's comma as the decimal point on a 1,234.56 invoice", () => {
    const typed = readKeypadDecimal("12,50", "comma-dot");

    expect(typed).toBe("12.50");
    expect(normalizeDecimalInput(typed, COMMA_DOT)).toBe("12.50");
    expect(readKeypadDecimal("12.5", "comma-dot")).toBe("12.5");
  });

  it("leaves a figure with the invoice's own separator alone", () => {
    expect(readKeypadDecimal("12.5,", "comma-dot")).toBe("12.5,");
    expect(readKeypadDecimal("12,5.", "dot-comma")).toBe("12,5.");
  });
});
