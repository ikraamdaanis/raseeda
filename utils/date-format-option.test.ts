import { describe, expect, it } from "vitest";
import { LABEL_LANGUAGES } from "~/consts/label-presets";
import { INVOICE_DATE_FORMATS } from "~/schema/invoice";
import { dateFormatOption } from "~/utils/date-format-option";

const MONTHS = Array.from({ length: 12 }, (_, month) => month);

describe("dateFormatOption", () => {
  it("writes today's date in each format", () => {
    const today = new Date(2026, 11, 25);

    expect(
      INVOICE_DATE_FORMATS.map(option => dateFormatOption(option, today, "en"))
    ).toEqual([
      "25 Dec 2026",
      "December 25, 2026",
      "25/12/2026",
      "12/25/2026",
      "2026-12-25"
    ]);
    expect(dateFormatOption("MMMM d, yyyy", today, "de")).toBe(
      "25. Dezember 2026"
    );
  });

  // German "Mai", French "juin" and Dutch "mei" have no shorter form, so the
  // short and the full month read the same (issue #293).
  it.each(LABEL_LANGUAGES)(
    "tells every format apart in every month (%s)",
    language => {
      for (const month of MONTHS) {
        const options = INVOICE_DATE_FORMATS.map(option =>
          dateFormatOption(option, new Date(2026, month, 25), language)
        );

        expect(new Set(options).size, options.join(" | ")).toBe(
          INVOICE_DATE_FORMATS.length
        );
      }
    }
  );

  // June and July are "Juni" and "Juli" either way too.
  it("shows the next month with a shorter form when today's has none", () => {
    const may = new Date(2026, 4, 31);

    expect(
      INVOICE_DATE_FORMATS.map(option => dateFormatOption(option, may, "de"))
    ).toEqual([
      "31. Aug. 2026",
      "31. August 2026",
      "31/08/2026",
      "08/31/2026",
      "2026-08-31"
    ]);
  });
});
