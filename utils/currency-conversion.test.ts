import { describe, expect, it } from "vitest";
import { invoiceDefault } from "~/stores/invoice-store";
import { calculateInvoiceTotals } from "~/utils/calculate-invoice-totals";
import {
  calculateConvertedTotals,
  convertAmount,
  formatConvertedAmount,
  formatExchangeRate,
  getCurrencyConversion,
  isSameCurrency
} from "~/utils/currency-conversion";

function conversionFor({
  currency,
  currencyCode,
  second
}: {
  currency: string;
  currencyCode: string;
  second: { currency: string; currencyCode: string };
}) {
  return getCurrencyConversion({
    sections: { ...invoiceDefault.sections, currencyConversion: true },
    currency,
    currencyCode,
    currencyConversion: { ...invoiceDefault.currencyConversion, ...second },
    theme: { font: "inter" }
  });
}

describe("getCurrencyConversion", () => {
  it("names each currency by its code", () => {
    const conversion = conversionFor({
      currency: "£",
      currencyCode: "GBP",
      second: { currency: "$", currencyCode: "USD" }
    });

    expect(conversion).toMatchObject({ fromCode: "GBP", toCode: "USD" });
  });

  it("names a preset saved without a code by the preset's code", () => {
    const conversion = conversionFor({
      currency: "£",
      currencyCode: "",
      second: { currency: "$", currencyCode: "" }
    });

    expect(conversion).toMatchObject({ fromCode: "GBP", toCode: "USD" });
  });

  it("names a custom currency without a code by its symbol", () => {
    const conversion = conversionFor({
      currency: "£",
      currencyCode: "GBP",
      second: { currency: "Rs", currencyCode: "" }
    });

    expect(conversion).toMatchObject({ fromCode: "GBP", toCode: "Rs" });
  });
});

describe("isSameCurrency", () => {
  it("reads a preset saved without a code as the preset's currency", () => {
    expect(
      isSameCurrency(
        { currency: "£", currencyCode: "" },
        { currency: "£", currencyCode: "GBP" }
      )
    ).toBe(true);
    expect(
      isSameCurrency(
        { currency: "$", currencyCode: "" },
        { currency: "$", currencyCode: "CAD" }
      )
    ).toBe(false);
  });
});

describe("formatConvertedAmount", () => {
  const conversion = {
    rate: 1.25,
    fromCode: "GBP",
    toCurrency: "$",
    toCode: "USD",
    toMarker: "$",
    toDecimals: 2
  };
  const money = {
    marker: "£",
    numberFormat: "comma-dot",
    position: "before",
    decimals: 2
  } as const;

  it("puts the minus sign of a negative amount before the marker", () => {
    expect(formatConvertedAmount(-5, conversion, money)).toBe("-$6.25");
    expect(
      formatConvertedAmount(
        -5,
        { ...conversion, toCurrency: "CHF", toMarker: "CHF" },
        money
      )
    ).toBe("-CHF\u00a06.25");
  });

  it("writes the second currency in the invoice's number format", () => {
    expect(
      formatConvertedAmount(1234.5, conversion, {
        ...money,
        numberFormat: "dot-comma",
        position: "after"
      })
    ).toBe("1.543,13\u00a0$");
  });

  it("rounds to the second currency's own decimals", () => {
    expect(
      formatConvertedAmount(
        10,
        {
          ...conversion,
          rate: 187.456,
          toCurrency: "¥",
          toCode: "JPY",
          toMarker: "¥",
          toDecimals: 0
        },
        money
      )
    ).toBe("¥1,875");
  });
});

describe("calculateConvertedTotals", () => {
  // £1,070.00 of lines at 20%, 5% and exempt, less £50, plus £25 in fees,
  // £500 paid, at 1.1734. Converting the total on its own gives €1,452.70,
  // a cent short of the converted rows above it.
  const totalsInput: Parameters<typeof calculateInvoiceTotals>[0] = {
    documentType: "invoice",
    items: [
      { id: "a", description: "", unit: "", quantity: 3, unitPrice: 333.33 },
      {
        id: "b",
        description: "",
        unit: "",
        quantity: 1,
        unitPrice: 49.99,
        tax: { percentage: 5, exempt: false }
      },
      {
        id: "c",
        description: "",
        unit: "",
        quantity: 2,
        unitPrice: 10.01,
        tax: { percentage: 0, exempt: true }
      }
    ],
    tax: { percentage: 20, exempt: false, note: "", perLine: true },
    discounts: 50,
    discountType: "fixed",
    fees: 25,
    amountPaid: 500,
    currency: "£",
    currencyCode: "GBP"
  };
  const totals = calculateInvoiceTotals(totalsInput);

  it("adds each sum up from the converted rows above it", () => {
    expect(
      calculateConvertedTotals({
        totals,
        conversion: { rate: 1.1734, toDecimals: 2 }
      })
    ).toEqual({
      subtotal: 1255.54,
      total: 1452.71,
      amountPaid: 586.7,
      balanceDue: 866.01
    });
  });

  it("reads zero at a rate of zero", () => {
    expect(
      calculateConvertedTotals({
        totals,
        conversion: { rate: 0, toDecimals: 2 }
      })
    ).toEqual({
      subtotal: 0,
      total: 0,
      amountPaid: 0,
      balanceDue: 0
    });
  });

  it("reads zero without a conversion", () => {
    expect(calculateConvertedTotals({ totals, conversion: null })).toEqual({
      subtotal: 0,
      total: 0,
      amountPaid: 0,
      balanceDue: 0
    });
  });

  it("adds a zero-decimal second currency up in whole units", () => {
    const converted = calculateConvertedTotals({
      totals,
      conversion: { rate: 187.456, toDecimals: 0 }
    });
    const lines = totals.items.reduce(
      (sum, item) =>
        sum + convertAmount(item.amount, { rate: 187.456, toDecimals: 0 }),
      0
    );

    expect(Number.isInteger(converted.total)).toBe(true);
    expect(converted.subtotal).toBe(lines);
  });

  // Converted on its own, £1,238.03 is €1,452.70, a cent short of the
  // €1,452.71 the rows add up to.
  it("pays the second currency's total when the whole total is paid", () => {
    const converted = calculateConvertedTotals({
      totals: { ...totals, amountPaid: totals.total },
      conversion: { rate: 1.1734, toDecimals: 2 }
    });

    expect(converted.amountPaid).toBe(converted.total);
    expect(converted.balanceDue).toBe(0);
  });

  it("leaves nothing due in the second currency on a receipt", () => {
    const receipt = calculateInvoiceTotals({
      ...totalsInput,
      documentType: "receipt",
      amountPaid: 0
    });

    expect(
      calculateConvertedTotals({
        totals: receipt,
        conversion: { rate: 1.1734, toDecimals: 2 }
      }).balanceDue
    ).toBe(0);
  });

  // Ten $1.00 lines are €10.10 at 1.005, though $10.01 on its own is only
  // €10.06.
  it("leaves nothing due in the second currency on an overpayment", () => {
    const overpaid = calculateInvoiceTotals({
      ...totalsInput,
      items: Array.from({ length: 10 }, (_, index) => ({
        id: String(index),
        description: "",
        unit: "",
        quantity: 1,
        unitPrice: 1
      })),
      tax: { percentage: 0, exempt: false, note: "", perLine: false },
      discounts: 0,
      fees: 0,
      amountPaid: 10.01
    });

    expect(
      calculateConvertedTotals({
        totals: overpaid,
        conversion: { rate: 1.005, toDecimals: 2 }
      }).balanceDue
    ).toBe(0);
  });

  it("converts a part payment on its own, as its row prints it", () => {
    const converted = calculateConvertedTotals({
      totals,
      conversion: { rate: 1.1734, toDecimals: 2 }
    });

    expect(converted.amountPaid).toBe(
      convertAmount(500, { rate: 1.1734, toDecimals: 2 })
    );
  });

  it("never reads a negative balance", () => {
    expect(
      calculateConvertedTotals({
        totals: { ...totals, amountPaid: 5000 },
        conversion: { rate: 1.1734, toDecimals: 2 }
      }).balanceDue
    ).toBe(0);
  });

  it("totals lines that net negative below zero, as the first currency does", () => {
    const credit = calculateInvoiceTotals({
      ...totalsInput,
      items: [{ ...totalsInput.items[0], quantity: 1, unitPrice: -100 }],
      discounts: 0,
      fees: 0,
      amountPaid: 0
    });

    expect(credit.total).toBeLessThan(0);
    expect(
      calculateConvertedTotals({
        totals: credit,
        conversion: { rate: 2, toDecimals: 2 }
      }).total
    ).toBe(-240);
  });
});

describe("the second currency's column", () => {
  // A seeded generator, so a failure always reproduces.
  function createRandom(seed: number) {
    let state = seed;

    return () => {
      state = (state * 1664525 + 1013904223) % 4294967296;

      return state / 4294967296;
    };
  }

  it("adds up, row by row, for any lines, rates, discount, fees and payment", () => {
    const random = createRandom(107);
    const pick = <T>(values: T[]) =>
      values[Math.floor(random() * values.length)];

    for (let run = 0; run < 2000; run++) {
      const rate = Number((random() * 200).toFixed(pick([2, 4, 6])));
      const totals = calculateInvoiceTotals({
        documentType: "invoice",
        items: Array.from(
          { length: 1 + Math.floor(random() * 6) },
          (_, index) => ({
            id: String(index),
            description: "",
            unit: "",
            quantity: pick([1, 2, 3, 0.5, 1.5, 7]),
            unitPrice: Number((random() * 5000).toFixed(2)),
            tax: pick([
              undefined,
              { percentage: 5, exempt: false },
              { percentage: 0, exempt: false },
              { percentage: 17.5, exempt: false },
              { percentage: 0, exempt: true }
            ])
          })
        ),
        tax: { percentage: 20, exempt: false, note: "", perLine: true },
        discounts: pick([0, 10, 99.99, 12.5]),
        discountType: pick(["fixed", "percentage"] as const),
        fees: pick([0, 25, 3.33]),
        amountPaid: pick([0, 100, 999.99]),
        currency: "£",
        currencyCode: "GBP"
      });
      const converted = calculateConvertedTotals({
        totals,
        conversion: { rate, toDecimals: 2 }
      });
      const toCents = (amount: number) => Math.round(amount * 100);
      const convertedCents = (amount: number) =>
        toCents(convertAmount(amount, { rate, toDecimals: 2 }));
      const lines = totals.items.reduce(
        (sum, item) => sum + convertedCents(item.amount),
        0
      );
      const tax = totals.taxGroups.reduce(
        (sum, group) => sum + convertedCents(group.taxAmount),
        0
      );

      expect(toCents(converted.subtotal)).toBe(lines);
      expect(toCents(converted.total)).toBe(
        Math.max(
          0,
          lines -
            convertedCents(totals.discountAmount) +
            tax +
            convertedCents(totals.fees)
        )
      );
      expect(toCents(converted.balanceDue)).toBe(
        Math.max(
          0,
          toCents(converted.total) - convertedCents(totals.amountPaid)
        )
      );
    }
  });
});

describe("formatExchangeRate", () => {
  it("writes the rate in the invoice's decimal separator, trailing zeros off", () => {
    expect(formatExchangeRate(1.2875, "comma-dot")).toBe("1.2875");
    expect(formatExchangeRate(1.2875, "dot-comma")).toBe("1,2875");
    expect(formatExchangeRate(1.2, "space-comma")).toBe("1,20");
    expect(formatExchangeRate(187.4561234, "comma-dot")).toBe("187.456123");
    expect(formatExchangeRate(2, "dot-comma")).toBe("2,00");
  });

  it("keeps six digits of a rate under 1, after its zeros (issue #281)", () => {
    expect(formatExchangeRate(0.0000393, "comma-dot")).toBe("0.0000393");
    expect(formatExchangeRate(0.0000004, "dot-comma")).toBe("0,0000004");
    expect(formatExchangeRate(0.00003931234567, "comma-dot")).toBe(
      "0.0000393123"
    );
    expect(formatExchangeRate(0.5, "comma-dot")).toBe("0.50");
    expect(formatExchangeRate(0.05123456789, "comma-dot")).toBe("0.0512346");
  });

  it("never writes an exponent (issue #284)", () => {
    expect(formatExchangeRate(1e22, "comma-dot")).toBe(
      "10000000000000000000000.00"
    );
  });
});

describe("a weak currency's rate (issue #281)", () => {
  function dongInDollars(rate: number) {
    return getCurrencyConversion({
      sections: { ...invoiceDefault.sections, currencyConversion: true },
      currency: "₫",
      currencyCode: "VND",
      theme: invoiceDefault.theme,
      currencyConversion: {
        ...invoiceDefault.currencyConversion,
        currency: "$",
        currencyCode: "USD",
        rate
      }
    });
  }

  it("converts at the rate typed, not one cut to six decimals", () => {
    const conversion = dongInDollars(0.0000393);

    if (!conversion) throw new Error("No conversion");

    expect(convertAmount(50_000_000, conversion)).toBe(1965);
  });

  it("converts at the rate it prints", () => {
    const conversion = dongInDollars(1.23456789);

    if (!conversion) throw new Error("No conversion");

    expect(conversion.rate).toBe(1.234568);
    expect(formatExchangeRate(conversion.rate, "comma-dot")).toBe("1.234568");
  });
});
