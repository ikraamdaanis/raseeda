import { format } from "date-fns";
import {
  inspectorFieldClassName,
  InspectorRow,
  InspectorSection
} from "~/components/editor/shell/inspector/inspector-controls";
import { NativeSelect } from "~/components/ui/select";
import { formatCurrency } from "~/consts/currencies";
import { DOCUMENT_TYPE_NAMES } from "~/consts/document-types";
import { LABEL_LANGUAGE_NAMES, LABEL_LANGUAGES } from "~/consts/label-presets";
import { documentActions } from "~/context/editor-session";
import { cn } from "~/lib/utils";
import {
  CURRENCY_POSITIONS,
  DOCUMENT_TYPES,
  INVOICE_DATE_FORMATS,
  INVOICE_NUMBER_FORMATS,
  INVOICE_PAPER_SIZES
} from "~/schema/invoice";
import { recordHistoryAction } from "~/stores/invoice-history";
import {
  useAmountFormatSlice,
  useDetailsSlice,
  useDocumentTypeSlice,
  useLabelLanguageSlice,
  useMoneyFormat,
  usePaperSizeSlice,
  usePrintedLanguage
} from "~/stores/invoice-selectors";
import type { LabelLanguage } from "~/types";
import { formatInvoiceDate } from "~/utils/format-invoice-date";
import { formatNumber } from "~/utils/format-number";

// How the invoice reads: its type, the language of its labels, how its dates
// and amounts are written and the paper it's cut to. Every value is changed
// on the page. A phone sets these in its form instead (`form-document.tsx`). The id stays "details", the section's name before it held only
// formats, so it opens as it was left.
export function FormatSection() {
  return (
    <InspectorSection id="details" title="Format">
      <DocumentTypeRow />
      <LanguageRow />
      <DateFormatRow />
      <NumberFormatRow />
      <CurrencyPositionRow />
      <PaperSizeRow />
    </InspectorSection>
  );
}

// Each format is shown as today's date written that way, in the language the
// document prints in, so the choice is obvious without reading a pattern.
export function dateFormatOption(
  option: (typeof INVOICE_DATE_FORMATS)[number],
  today: Date,
  language: LabelLanguage
) {
  return formatInvoiceDate(format(today, "yyyy-MM-dd"), option, language);
}

// Each format is shown as a sample amount written that way.
export function numberFormatOption(
  option: (typeof INVOICE_NUMBER_FORMATS)[number]
) {
  return formatNumber(1234567.89, { numberFormat: option, decimals: 2 });
}

// Which side of the figure the currency sits, shown as an amount in the
// invoice's own currency and format.
export function currencyPositionOption(
  position: (typeof CURRENCY_POSITIONS)[number],
  money: ReturnType<typeof useMoneyFormat>
) {
  return `${position === "before" ? "Before" : "After"}: ${formatCurrency(1234.5, { ...money, position })}`;
}

function DateFormatRow() {
  const { dateFormat, setDateFormat } = useDetailsSlice();
  const language = usePrintedLanguage();
  const today = new Date();

  return (
    <InspectorRow label="Date format" htmlFor="inspector-date-format">
      <NativeSelect
        id="inspector-date-format"
        value={dateFormat}
        onChange={event => {
          const next = INVOICE_DATE_FORMATS.find(
            option => option === event.target.value
          );

          if (next) setDateFormat(next);
        }}
        className={cn(inspectorFieldClassName, "pr-7")}
      >
        {INVOICE_DATE_FORMATS.map(option => (
          <option key={option} value={option}>
            {dateFormatOption(option, today, language)}
          </option>
        ))}
      </NativeSelect>
    </InspectorRow>
  );
}

function NumberFormatRow() {
  const { numberFormat, setNumberFormat } = useAmountFormatSlice();

  return (
    <InspectorRow label="Number format" htmlFor="inspector-number-format">
      <NativeSelect
        id="inspector-number-format"
        value={numberFormat}
        onChange={event => {
          const next = INVOICE_NUMBER_FORMATS.find(
            option => option === event.target.value
          );

          if (next) setNumberFormat(next);
        }}
        className={cn(inspectorFieldClassName, "pr-7")}
      >
        {INVOICE_NUMBER_FORMATS.map(option => (
          <option key={option} value={option}>
            {numberFormatOption(option)}
          </option>
        ))}
      </NativeSelect>
    </InspectorRow>
  );
}

function CurrencyPositionRow() {
  const { currencyPosition, setCurrencyPosition } = useAmountFormatSlice();
  const money = useMoneyFormat();

  return (
    <InspectorRow label="Symbol" htmlFor="inspector-currency-position">
      <NativeSelect
        id="inspector-currency-position"
        value={currencyPosition}
        onChange={event => {
          const next = CURRENCY_POSITIONS.find(
            option => option === event.target.value
          );

          if (next) setCurrencyPosition(next);
        }}
        className={cn(inspectorFieldClassName, "pr-7")}
      >
        {CURRENCY_POSITIONS.map(position => (
          <option key={position} value={position}>
            {currencyPositionOption(position, money)}
          </option>
        ))}
      </NativeSelect>
    </InspectorRow>
  );
}

// What kind of document it is. Changing it swaps the title and the labels
// still on the old type's defaults; renamed ones stay as typed.
function DocumentTypeRow() {
  const { documentType } = useDocumentTypeSlice();

  return (
    <InspectorRow label="Type" htmlFor="inspector-document-type">
      <NativeSelect
        id="inspector-document-type"
        value={documentType}
        onChange={event => {
          const next = DOCUMENT_TYPES.find(
            option => option === event.target.value
          );

          if (next) void documentActions.changeDocumentType(next);
        }}
        className={cn(inspectorFieldClassName, "pr-7")}
      >
        {DOCUMENT_TYPES.map(option => (
          <option key={option} value={option}>
            {DOCUMENT_TYPE_NAMES[option]}
          </option>
        ))}
      </NativeSelect>
    </InspectorRow>
  );
}

// The language every printed label is in. Picking one overwrites them all as
// one undo step; renaming one afterwards keeps what's typed, and the row then
// reads "Custom labels" until a language is picked again.
function LanguageRow() {
  const { language, setLabelLanguage } = useLabelLanguageSlice();

  return (
    <InspectorRow label="Language" htmlFor="inspector-label-language">
      <NativeSelect
        id="inspector-label-language"
        value={language ?? ""}
        onChange={event => {
          const next = LABEL_LANGUAGES.find(
            option => option === event.target.value
          );

          if (!next) return;

          recordHistoryAction("Language", "page", () => {
            setLabelLanguage(next);
          });
        }}
        className={cn(inspectorFieldClassName, "pr-7")}
      >
        {language === null && (
          <option value="" disabled>
            Custom labels
          </option>
        )}
        {LABEL_LANGUAGES.map(option => (
          <option key={option} value={option}>
            {LABEL_LANGUAGE_NAMES[option]}
          </option>
        ))}
      </NativeSelect>
    </InspectorRow>
  );
}

export const PAPER_SIZE_LABELS = {
  A4: "A4 · 210 × 297 mm",
  Letter: "Letter · 8.5 × 11 in"
};

// The page the PDF, the canvas and print are cut to.
function PaperSizeRow() {
  const { paperSize, setPaperSize } = usePaperSizeSlice();

  return (
    <InspectorRow label="Paper" htmlFor="inspector-paper-size">
      <NativeSelect
        id="inspector-paper-size"
        value={paperSize}
        onChange={event => {
          const next = INVOICE_PAPER_SIZES.find(
            option => option === event.target.value
          );

          if (next) setPaperSize(next);
        }}
        className={cn(inspectorFieldClassName, "pr-7")}
      >
        {INVOICE_PAPER_SIZES.map(option => (
          <option key={option} value={option}>
            {PAPER_SIZE_LABELS[option]}
          </option>
        ))}
      </NativeSelect>
    </InspectorRow>
  );
}
