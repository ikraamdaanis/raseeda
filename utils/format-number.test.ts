import { describe, expect, it } from "vitest";
import type { InvoiceNumberFormat } from "~/types";
import {
  MAX_TYPED_NUMBER,
  formatNumber,
  formatPlainNumber,
  roundToDecimals,
  toPlainString
} from "~/utils/format-number";

describe("formatNumber", () => {
  it("groups and separates as each format does", () => {
    const format = (numberFormat: InvoiceNumberFormat) =>
      formatNumber(1234567.891, { numberFormat, decimals: 2 });

    expect(format("comma-dot")).toBe("1,234,567.89");
    expect(format("dot-comma")).toBe("1.234.567,89");
    expect(format("space-comma")).toBe("1 234 567,89");
    expect(format("apostrophe-dot")).toBe("1’234’567.89");
    expect(format("indian")).toBe("12,34,567.89");
  });

  it("groups Indian amounts in pairs above the last three digits", () => {
    const indian = (value: number) =>
      formatNumber(value, { numberFormat: "indian", decimals: 0 });

    expect(indian(999)).toBe("999");
    expect(indian(1000)).toBe("1,000");
    expect(indian(100000)).toBe("1,00,000");
    expect(indian(123456789)).toBe("12,34,56,789");
  });

  it("writes the figure without its sign", () => {
    expect(formatNumber(-5.5, { numberFormat: "comma-dot", decimals: 2 })).toBe(
      "5.50"
    );
  });

  it("writes whole units for a zero-decimal currency", () => {
    expect(
      formatNumber(1234.5, { numberFormat: "dot-comma", decimals: 0 })
    ).toBe("1.235");
  });
});

describe("formatPlainNumber", () => {
  it("writes a quantity or rate with the format's decimal separator only", () => {
    expect(formatPlainNumber(1.5, "dot-comma")).toBe("1,5");
    expect(formatPlainNumber(1234.5, "space-comma")).toBe("1234,5");
    expect(formatPlainNumber(17.5, "comma-dot")).toBe("17.5");
    expect(formatPlainNumber("12.50", "dot-comma")).toBe("12,50");
  });
});

describe("roundToDecimals", () => {
  it("rounds halves away from zero, past floating-point error", () => {
    expect(roundToDecimals(1.005, 2)).toBe(1.01);
    expect(roundToDecimals(-1.005, 2)).toBe(-1.01);
    expect(roundToDecimals(2.5, 0)).toBe(3);
    expect(roundToDecimals(-2.5, 0)).toBe(-3);
    expect(roundToDecimals(0.1 + 0.2, 2)).toBe(0.3);
  });
});

describe("a figure too large to hold exactly (issue #284)", () => {
  it("is still written in digits, never with an exponent", () => {
    const format = { numberFormat: "comma-dot", decimals: 2 } as const;

    expect(formatNumber(1e22, format)).toBe(
      "10,000,000,000,000,000,000,000.00"
    );
    expect(formatNumber(-1.5e22, format)).toBe(
      "15,000,000,000,000,000,000,000.00"
    );
    expect(formatNumber(1e21, { numberFormat: "dot-comma", decimals: 0 })).toBe(
      "1.000.000.000.000.000.000.000"
    );
    expect(formatPlainNumber(1e22, "comma-dot")).toBe(
      "10000000000000000000000"
    );
    expect(formatPlainNumber(0.0000001, "dot-comma")).toBe("0,0000001");
  });

  it("is exact to the cent up to the most a field takes", () => {
    const format = { numberFormat: "comma-dot", decimals: 2 } as const;

    expect(formatNumber(MAX_TYPED_NUMBER + 0.99, format)).toBe(
      "999,999,999,999.99"
    );
    expect(formatNumber(MAX_TYPED_NUMBER * 9 + 0.07, format)).toBe(
      "8,999,999,999,991.07"
    );
  });
});

describe("toPlainString", () => {
  it("writes a very small or very large number without an exponent", () => {
    expect(toPlainString(0.0000004)).toBe("0.0000004");
    expect(toPlainString(-3.93e-8)).toBe("-0.0000000393");
    expect(toPlainString(1e21)).toBe("1000000000000000000000");
    expect(toPlainString(-1.5e22)).toBe("-15000000000000000000000");
  });

  it("writes any other number as String does", () => {
    expect(toPlainString(0)).toBe("0");
    expect(toPlainString(12.5)).toBe("12.5");
    expect(toPlainString(-0.001)).toBe("-0.001");
  });
});
