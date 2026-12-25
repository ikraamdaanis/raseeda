import { addMonths, format } from "date-fns";
import type { Invoice, LabelLanguage } from "~/types";
import { formatInvoiceDate } from "~/utils/format-invoice-date";

// What the date format pickers call a format: today's date written that way,
// in the language the document prints in, so the choice is obvious without
// reading a pattern. Outside English the short and the full month are told
// apart only by the month's name, and some months have no shorter form
// (German "Mai", French "juin", Dutch "mei"), so in one of those every option
// shows the same day in the next month that has one (issue #293).
export function dateFormatOption(
  option: Invoice["dateFormat"],
  today: Date,
  language: LabelLanguage
) {
  return formatInvoiceDate(getSampleDate(today, language), option, language);
}

function getSampleDate(today: Date, language: LabelLanguage) {
  for (let months = 0; months < 12; months++) {
    const sample = format(addMonths(today, months), "yyyy-MM-dd");
    const short = formatInvoiceDate(sample, "d MMM yyyy", language);
    const long = formatInvoiceDate(sample, "MMMM d, yyyy", language);

    if (short !== long) return sample;
  }

  return format(today, "yyyy-MM-dd");
}
