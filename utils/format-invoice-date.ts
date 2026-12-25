import { format, isSameDay, isSameMonth, isSameYear } from "date-fns";
import { de } from "date-fns/locale/de";
import { enUS } from "date-fns/locale/en-US";
import { es } from "date-fns/locale/es";
import { fr } from "date-fns/locale/fr";
import { it } from "date-fns/locale/it";
import { nl } from "date-fns/locale/nl";
import { pl } from "date-fns/locale/pl";
import { pt } from "date-fns/locale/pt";
import type { Invoice, LabelLanguage } from "~/types";
import { readInvoiceDateRange } from "~/utils/read-invoice-date";

// How each language writes a date with its month in words (issue #293): the
// day, the day with a short and with a full month, and the year that follows
// each. German sets a full stop after the day ("25. Dez. 2026"), Spanish and
// Portuguese join a full month with "de" ("25 de diciembre de 2026"), and
// the months' names are date-fns's, which differ from CLDR's in places: each
// language's own abbreviations ("déc.", "gru") and Polish's genitive
// ("25 grudnia 2026").
const WORDED_DATES = {
  en: {
    locale: enUS,
    day: "d",
    short: { dayMonth: "d MMM", year: " yyyy" },
    long: { dayMonth: "d MMMM", year: " yyyy" }
  },
  de: {
    locale: de,
    day: "d.",
    short: { dayMonth: "d. MMM", year: " yyyy" },
    long: { dayMonth: "d. MMMM", year: " yyyy" }
  },
  fr: {
    locale: fr,
    day: "d",
    short: { dayMonth: "d MMM", year: " yyyy" },
    long: { dayMonth: "d MMMM", year: " yyyy" }
  },
  es: {
    locale: es,
    day: "d",
    short: { dayMonth: "d MMM", year: " yyyy" },
    long: { dayMonth: "d 'de' MMMM", year: " 'de' yyyy" }
  },
  it: {
    locale: it,
    day: "d",
    short: { dayMonth: "d MMM", year: " yyyy" },
    long: { dayMonth: "d MMMM", year: " yyyy" }
  },
  nl: {
    locale: nl,
    day: "d",
    short: { dayMonth: "d MMM", year: " yyyy" },
    long: { dayMonth: "d MMMM", year: " yyyy" }
  },
  pt: {
    locale: pt,
    day: "d",
    short: { dayMonth: "d MMM", year: " yyyy" },
    long: { dayMonth: "d 'de' MMMM", year: " 'de' yyyy" }
  },
  pl: {
    locale: pl,
    day: "d",
    short: { dayMonth: "d MMM", year: " yyyy" },
    long: { dayMonth: "d MMMM", year: " yyyy" }
  }
} as const satisfies Record<LabelLanguage, object>;

// Writes a date or range the way the invoice asks, in the language the
// document prints in, whether it was picked or typed by hand before the field
// had a calendar. Anything that doesn't read as a date is shown as it is. The
// two worded formats keep their meaning in every language, a short month and
// a full one: only English sets the month first, so "MMMM d, yyyy" is
// "25. Dezember 2026" in German.
export function formatInvoiceDate(
  value: string,
  dateFormat: Invoice["dateFormat"],
  language: LabelLanguage = "en"
): string {
  const range = readInvoiceDateRange(value);

  if (!range) return value;

  const { from, to } = range;

  if (dateFormat === "d MMM yyyy") {
    return formatWordedRange({ from, to, month: "short", language });
  }

  if (dateFormat === "MMMM d, yyyy") {
    return language === "en"
      ? formatMonthFirstRange(from, to)
      : formatWordedRange({ from, to, month: "long", language });
  }

  if (isSameDay(from, to)) return format(from, dateFormat);

  return `${format(from, dateFormat)} – ${format(to, dateFormat)}`;
}

// The service period always names its months in full ("1–30 September 2026"),
// whatever the date format. In English the format decides the order: month
// first for the two US formats, day first for the rest.
export function formatServicePeriod(
  value: string,
  dateFormat: Invoice["dateFormat"],
  language: LabelLanguage = "en"
): string {
  const range = readInvoiceDateRange(value);

  if (!range) return value;

  const { from, to } = range;
  const isMonthFirst =
    language === "en" &&
    (dateFormat === "MMMM d, yyyy" || dateFormat === "MM/dd/yyyy");

  return isMonthFirst
    ? formatMonthFirstRange(from, to)
    : formatWordedRange({ from, to, month: "long", language });
}

// A worded range shares what both ends have in common, the way a range is
// written by hand ("1–31 Oct 2026", "1.–31. Okt. 2026"); one across years
// prints both ends, and one day prints as a date.
function formatWordedRange({
  from,
  to,
  month,
  language
}: {
  from: Date;
  to: Date;
  month: "short" | "long";
  language: LabelLanguage;
}): string {
  const { locale, day } = WORDED_DATES[language];
  const { dayMonth, year } = WORDED_DATES[language][month];
  const whole = `${dayMonth}${year}`;
  const end = format(to, whole, { locale });

  if (isSameDay(from, to)) return end;

  if (!isSameYear(from, to)) {
    return `${format(from, whole, { locale })} – ${end}`;
  }

  return isSameMonth(from, to)
    ? `${format(from, day, { locale })}–${end}`
    : `${format(from, dayMonth, { locale })} – ${end}`;
}

// English with the month first: "October 1–31, 2026".
function formatMonthFirstRange(from: Date, to: Date): string {
  const whole = "MMMM d, yyyy";

  if (isSameDay(from, to)) return format(from, whole);

  if (!isSameYear(from, to)) {
    return `${format(from, whole)} – ${format(to, whole)}`;
  }

  return isSameMonth(from, to)
    ? `${format(from, "MMMM d")}–${format(to, "d, yyyy")}`
    : `${format(from, "MMMM d")} – ${format(to, whole)}`;
}
