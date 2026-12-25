import { describe, expect, it } from "vitest";
import { createBlankInvoice } from "~/stores/invoice-store";
import type { LabelLanguage } from "~/types";
import { buildInvoiceViewModel } from "~/utils/build-invoice-view-model";
import { buildExchangeRateLine } from "~/utils/exchange-rate-line";
import {
  formatInvoiceDate,
  formatServicePeriod
} from "~/utils/format-invoice-date";
import { applyLabelPreset, getPrintedLanguage } from "~/utils/label-preset";

describe("invoice dates", () => {
  it("writes a stored date in each format", () => {
    expect(formatInvoiceDate("2026-10-07", "d MMM yyyy")).toBe("7 Oct 2026");
    expect(formatInvoiceDate("2026-10-07", "MMMM d, yyyy")).toBe(
      "October 7, 2026"
    );
    expect(formatInvoiceDate("2026-10-07", "dd/MM/yyyy")).toBe("07/10/2026");
    expect(formatInvoiceDate("2026-10-07", "MM/dd/yyyy")).toBe("10/07/2026");
    expect(formatInvoiceDate("2026-10-07", "yyyy-MM-dd")).toBe("2026-10-07");
  });

  it("leaves a value that isn't a date as it is", () => {
    expect(formatInvoiceDate("next Tuesday", "d MMM yyyy")).toBe(
      "next Tuesday"
    );
    expect(formatInvoiceDate("", "d MMM yyyy")).toBe("");
  });

  it("writes a stored range, sharing what both ends have in common", () => {
    const sameMonth = "2026-10-01/2026-10-31";
    const sameYear = "2026-10-15/2026-11-14";
    const acrossYears = "2026-12-01/2027-01-31";

    expect(formatInvoiceDate(sameMonth, "d MMM yyyy")).toBe("1–31 Oct 2026");
    expect(formatInvoiceDate(sameYear, "d MMM yyyy")).toBe(
      "15 Oct – 14 Nov 2026"
    );
    expect(formatInvoiceDate(acrossYears, "d MMM yyyy")).toBe(
      "1 Dec 2026 – 31 Jan 2027"
    );
    expect(formatInvoiceDate(sameMonth, "MMMM d, yyyy")).toBe(
      "October 1–31, 2026"
    );
    expect(formatInvoiceDate(sameYear, "MMMM d, yyyy")).toBe(
      "October 15 – November 14, 2026"
    );
    expect(formatInvoiceDate(sameMonth, "dd/MM/yyyy")).toBe(
      "01/10/2026 – 31/10/2026"
    );
  });

  it("writes a one-day range as a single date", () => {
    expect(formatInvoiceDate("2026-10-31/2026-10-31", "d MMM yyyy")).toBe(
      "31 Oct 2026"
    );
  });

  it("leaves a backwards or malformed range as it is", () => {
    expect(formatInvoiceDate("2026-10-31/2026-10-01", "d MMM yyyy")).toBe(
      "2026-10-31/2026-10-01"
    );
    expect(formatInvoiceDate("2026-10-07T00:00:00.000Z", "d MMM yyyy")).toBe(
      "2026-10-07T00:00:00.000Z"
    );
  });

  it("rewrites a date typed by hand in the invoice's format", () => {
    expect(formatInvoiceDate("31 October 2026", "d MMM yyyy")).toBe(
      "31 Oct 2026"
    );
    expect(formatInvoiceDate("Oct 31, 2026", "dd/MM/yyyy")).toBe("31/10/2026");
    expect(formatInvoiceDate("1–31 October 2026", "d MMM yyyy")).toBe(
      "1–31 Oct 2026"
    );
  });

  it("names the service period's months in full in every date format", () => {
    const september = "2026-09-01/2026-09-30";
    const acrossMonths = "2026-09-28/2026-10-03";
    const acrossYears = "2026-12-01/2027-01-05";

    for (const dateFormat of [
      "d MMM yyyy",
      "dd/MM/yyyy",
      "yyyy-MM-dd"
    ] as const) {
      expect(formatServicePeriod(september, dateFormat)).toBe(
        "1–30 September 2026"
      );
      expect(formatServicePeriod(acrossMonths, dateFormat)).toBe(
        "28 September – 3 October 2026"
      );
      expect(formatServicePeriod(acrossYears, dateFormat)).toBe(
        "1 December 2026 – 5 January 2027"
      );
      expect(formatServicePeriod("2026-09-30", dateFormat)).toBe(
        "30 September 2026"
      );
    }

    for (const dateFormat of ["MMMM d, yyyy", "MM/dd/yyyy"] as const) {
      expect(formatServicePeriod(september, dateFormat)).toBe(
        "September 1–30, 2026"
      );
      expect(formatServicePeriod(acrossMonths, dateFormat)).toBe(
        "September 28 – October 3, 2026"
      );
      expect(formatServicePeriod(acrossYears, dateFormat)).toBe(
        "December 1, 2026 – January 5, 2027"
      );
    }
  });

  it("leaves a typed service period as it is", () => {
    expect(formatServicePeriod("Q3 2026", "d MMM yyyy")).toBe("Q3 2026");
  });

  it("rewrites a service period typed as a range in full months", () => {
    expect(formatServicePeriod("1-30 Sep 2026", "d MMM yyyy")).toBe(
      "1–30 September 2026"
    );
    expect(formatServicePeriod("Oct 1–31, 2026", "MMMM d, yyyy")).toBe(
      "October 1–31, 2026"
    );
  });

  it("prints the service period in full months on the PDF", () => {
    const viewModel = buildInvoiceViewModel({
      ...createBlankInvoice(),
      servicePeriod: "2026-09-01/2026-09-30",
      dateFormat: "d MMM yyyy"
    });
    const servicePeriod = viewModel.detailRows.find(
      row => row.id === "servicePeriod"
    );

    expect(servicePeriod?.value).toBe("1–30 September 2026");
  });

  it("prints the PDF's dates in the invoice's format", () => {
    const viewModel = buildInvoiceViewModel({
      ...createBlankInvoice(),
      invoiceDate: "2026-10-17",
      dueDate: "2026-11-16",
      dateFormat: "MMMM d, yyyy"
    });
    const values = Object.fromEntries(
      viewModel.detailRows.map(row => [row.id, row.value])
    );

    expect(values.invoiceDate).toBe("October 17, 2026");
    expect(values.dueDate).toBe("November 16, 2026");
  });
});

// A document prints its dates in the language its labels are in (issue
// #293), each written the way that language writes them.
describe("dates in the document's language", () => {
  it("writes a short month as each language abbreviates it", () => {
    const written = (language: LabelLanguage) =>
      formatInvoiceDate("2026-12-25", "d MMM yyyy", language);

    expect(written("en")).toBe("25 Dec 2026");
    expect(written("de")).toBe("25. Dez. 2026");
    expect(written("fr")).toBe("25 déc. 2026");
    expect(written("es")).toBe("25 dic 2026");
    expect(written("it")).toBe("25 dic 2026");
    expect(written("nl")).toBe("25 dec. 2026");
    expect(written("pt")).toBe("25 dez 2026");
    expect(written("pl")).toBe("25 gru 2026");
  });

  it("keeps the full-month format a full month, day first outside English", () => {
    const written = (language: LabelLanguage) =>
      formatInvoiceDate("2026-03-01", "MMMM d, yyyy", language);

    expect(written("en")).toBe("March 1, 2026");
    expect(written("de")).toBe("1. März 2026");
    expect(written("fr")).toBe("1 mars 2026");
    expect(written("es")).toBe("1 de marzo de 2026");
    expect(written("it")).toBe("1 marzo 2026");
    expect(written("nl")).toBe("1 maart 2026");
    expect(written("pt")).toBe("1 de março de 2026");
    expect(written("pl")).toBe("1 marca 2026");
  });

  it("leaves the numeric formats as they are", () => {
    expect(formatInvoiceDate("2026-12-25", "dd/MM/yyyy", "de")).toBe(
      "25/12/2026"
    );
    expect(formatInvoiceDate("2026-12-25", "MM/dd/yyyy", "fr")).toBe(
      "12/25/2026"
    );
    expect(formatInvoiceDate("2026-12-25", "yyyy-MM-dd", "pl")).toBe(
      "2026-12-25"
    );
  });

  it("writes a range the way the language does", () => {
    const sameMonth = "2026-10-01/2026-10-31";
    const sameYear = "2026-10-15/2026-11-14";

    expect(formatInvoiceDate(sameMonth, "d MMM yyyy", "de")).toBe(
      "1.–31. Okt. 2026"
    );
    expect(formatInvoiceDate(sameYear, "d MMM yyyy", "de")).toBe(
      "15. Okt. – 14. Nov. 2026"
    );
    expect(formatInvoiceDate(sameYear, "MMMM d, yyyy", "es")).toBe(
      "15 de octubre – 14 de noviembre de 2026"
    );
    expect(formatInvoiceDate("2026-12-01/2027-01-31", "d MMM yyyy", "fr")).toBe(
      "1 déc. 2026 – 31 janv. 2027"
    );
  });

  it("names a service period's month in full in the language", () => {
    const october = "2026-10-01/2026-10-31";

    expect(formatServicePeriod(october, "dd/MM/yyyy", "de")).toBe(
      "1.–31. Oktober 2026"
    );
    expect(formatServicePeriod(october, "MM/dd/yyyy", "de")).toBe(
      "1.–31. Oktober 2026"
    );
    expect(formatServicePeriod(october, "d MMM yyyy", "fr")).toBe(
      "1–31 octobre 2026"
    );
    expect(formatServicePeriod(october, "d MMM yyyy", "es")).toBe(
      "1–31 de octubre de 2026"
    );
    expect(formatServicePeriod(october, "d MMM yyyy", "pl")).toBe(
      "1–31 października 2026"
    );
    expect(formatServicePeriod(october, "MM/dd/yyyy", "en")).toBe(
      "October 1–31, 2026"
    );
  });

  it("prints a German invoice's dates in German throughout", () => {
    const blank = applyLabelPreset(createBlankInvoice(), "de");
    const invoice = {
      ...blank,
      invoiceDate: "2026-12-25",
      dueDate: "2027-01-24",
      servicePeriod: "2026-10-01/2026-10-31",
      items: [{ ...blank.items[0], quantity: 1, unitPrice: 100 }],
      amountPaid: 40,
      paidDate: "2026-12-26",
      currencyConversion: {
        ...blank.currencyConversion,
        currencyCode: "EUR",
        currency: "€",
        rate: 1.08,
        date: "2026-12-24"
      },
      sections: {
        ...blank.sections,
        servicePeriod: true,
        amountPaid: true,
        currencyConversion: true
      }
    };
    const model = buildInvoiceViewModel(invoice);
    const detail = (id: string) =>
      model.detailRows.find(row => row.id === id)?.value;

    expect(detail("invoiceDate")).toBe("25. Dez. 2026");
    expect(detail("dueDate")).toBe("24. Jan. 2027");
    expect(detail("servicePeriod")).toBe("1.–31. Oktober 2026");
    expect(
      model.summaryRows.find(row => row.id === "amountPaid")?.label
    ).toContain("(26. Dez. 2026)");
    expect(model.conversion).not.toBeNull();

    if (model.conversion) {
      expect(
        buildExchangeRateLine({
          conversion: model.conversion,
          currencyConversion: invoice.currencyConversion,
          dateFormat: invoice.dateFormat,
          numberFormat: invoice.numberFormat,
          language: getPrintedLanguage(invoice)
        })
      ).toContain("24. Dez. 2026");
    }
  });
});
