import { currencyOptions } from "~/consts/currencies";
import { STORED_INVOICE_FORMATS } from "~/consts/invoice-defaults";
import { REGION_CURRENCIES } from "~/consts/region-currencies";
import type {
  CurrencyPosition,
  Invoice,
  InvoiceNumberFormat,
  InvoicePaperSize,
  LabelLanguage
} from "~/types";
import { readLabelLanguage } from "~/utils/label-preset";

// Where Letter is the paper size, as CLDR's paper-size territories have it.
// Everywhere else is A4. Intl has nothing for paper, so this stays a list.
const LETTER_REGIONS = new Set([
  "BZ",
  "CA",
  "CL",
  "CO",
  "CR",
  "GT",
  "MX",
  "NI",
  "PA",
  "PH",
  "PR",
  "SV",
  "US",
  "VE"
]);

// Big enough for every grouping to show: 1,234,567.89 or 12,34,567.89.
const SAMPLE_AMOUNT = 1234567.89;

// Browsers differ in which space (U+0020, U+00A0, U+202F) and which
// apostrophe (U+0027, U+2019) a locale groups with, so match the kind.
function getSeparatorKind(separator: string) {
  if (separator === "," || separator === ".") return separator;
  if (/^\s$/.test(separator)) return "space";
  if (separator === "'" || separator === "’") return "apostrophe";

  return null;
}

function getNumberFormat(
  parts: Intl.NumberFormatPart[]
): InvoiceNumberFormat | null {
  const group = parts.find(part => part.type === "group")?.value ?? "";
  const decimal = parts.find(part => part.type === "decimal")?.value ?? "";
  const integers = parts.filter(part => part.type === "integer");
  const groupKind = getSeparatorKind(group);
  const decimalKind = getSeparatorKind(decimal);

  if (groupKind === "," && decimalKind === ".") {
    return integers.length > 2 && integers[1]?.value.length === 2
      ? "indian"
      : "comma-dot";
  }

  if (groupKind === "." && decimalKind === ",") return "dot-comma";
  if (groupKind === "space" && decimalKind === ",") return "space-comma";
  if (groupKind === "apostrophe" && decimalKind === ".") {
    return "apostrophe-dot";
  }

  return null;
}

function getCurrencyPosition(
  parts: Intl.NumberFormatPart[]
): CurrencyPosition | null {
  const currencyIndex = parts.findIndex(part => part.type === "currency");
  const integerIndex = parts.findIndex(part => part.type === "integer");

  if (currencyIndex === -1 || integerIndex === -1) return null;

  return currencyIndex < integerIndex ? "before" : "after";
}

// The currency a region bills in, with its symbol: a preset's own ("£",
// "CHF"), else the narrow one Intl writes it with ("₹", "zł", "R$"). A region
// not listed, or none, bills in US dollars.
function getRegionCurrency(
  region: string | undefined
): Pick<Invoice, "currency" | "currencyCode"> {
  const currencyCode = (region && REGION_CURRENCIES.get(region)) || "USD";
  const preset = currencyOptions.find(option => option.code === currencyCode);

  if (preset) return { currency: preset.symbol, currencyCode };

  const symbol = new Intl.NumberFormat("en", {
    style: "currency",
    currency: currencyCode,
    currencyDisplay: "narrowSymbol"
  })
    .formatToParts(0)
    .find(part => part.type === "currency")?.value;

  return { currency: symbol ?? currencyCode, currencyCode };
}

// The locale the browser's language names, or none when it isn't a valid
// tag or Intl has no data for it ("xx").
function getLocale(tag: string) {
  try {
    const locale = new Intl.Locale(tag.replaceAll("_", "-"));

    if (Intl.NumberFormat.supportedLocalesOf(locale.baseName).length === 0) {
      return null;
    }

    return locale;
  } catch {
    return null;
  }
}

// A new blank invoice's currency, number format, currency position and paper
// size, from the browser's language as Intl writes an amount in it: someone
// in Berlin starts on 1.234,56 € and A4, someone in Chicago on $1,234.56 and
// Letter. A bare language takes its most common region ("de" is Germany).
// Whatever Intl can't answer gets the stored-invoice defaults. Its labels
// start in the browser's language when there's a preset for it (issue #126),
// and in English otherwise.
export function getLocaleDefaults(tag: string | undefined): {
  currency: string;
  currencyCode: string;
  numberFormat: InvoiceNumberFormat;
  currencyPosition: CurrencyPosition;
  paperSize: InvoicePaperSize;
  language: LabelLanguage;
} {
  const locale = tag ? getLocale(tag) : null;

  if (!locale) {
    return {
      ...getRegionCurrency(undefined),
      ...STORED_INVOICE_FORMATS,
      language: "en"
    };
  }

  const region = locale.maximize().region;
  // Where the currency sits doesn't depend on which currency it is, so any
  // one does.
  const parts = new Intl.NumberFormat(locale.baseName, {
    style: "currency",
    currency: "EUR"
  }).formatToParts(SAMPLE_AMOUNT);

  return {
    ...getRegionCurrency(region),
    numberFormat: getNumberFormat(parts) ?? STORED_INVOICE_FORMATS.numberFormat,
    currencyPosition:
      getCurrencyPosition(parts) ?? STORED_INVOICE_FORMATS.currencyPosition,
    paperSize:
      region && LETTER_REGIONS.has(region)
        ? "Letter"
        : STORED_INVOICE_FORMATS.paperSize,
    language: readLabelLanguage(locale.language)
  };
}

// The browser's language, or none where there's no browser (the server
// render, a script).
export function getBrowserLanguage(): string | undefined {
  return typeof navigator === "undefined" ? undefined : navigator.language;
}
