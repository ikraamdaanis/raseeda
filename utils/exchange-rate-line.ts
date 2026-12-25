import type {
  CurrencyConversion,
  Invoice,
  InvoiceNumberFormat,
  LabelLanguage
} from "~/types";
import { formatExchangeRate } from "~/utils/currency-conversion";
import { formatInvoiceDate } from "~/utils/format-invoice-date";
import { getPrintedWord } from "~/utils/label-preset";

// The line under the totals, its date in the language the document prints
// in: "Exchange rate: 1 GBP = 1.2875 USD (Bank of England rate, 30 Oct
// 2026)". It has a file of its own so the date formatter's locales stay out
// of the home page's download: utils/track.ts reads section-visibility,
// which reads currency-conversion.
export function buildExchangeRateLine({
  conversion,
  currencyConversion,
  dateFormat,
  numberFormat,
  language
}: {
  conversion: CurrencyConversion;
  currencyConversion: Invoice["currencyConversion"];
  dateFormat: Invoice["dateFormat"];
  numberFormat: InvoiceNumberFormat;
  language: LabelLanguage;
}): string {
  const source = currencyConversion.source.trim();
  const date = currencyConversion.date
    ? formatInvoiceDate(currencyConversion.date, dateFormat, language)
    : "";
  const details = [source, date].filter(Boolean);
  const rate = `${getPrintedWord("exchangeRate", language)}: 1 ${conversion.fromCode} = ${formatExchangeRate(conversion.rate, numberFormat)} ${conversion.toCode}`;

  return details.length > 0 ? `${rate} (${details.join(", ")})` : rate;
}
