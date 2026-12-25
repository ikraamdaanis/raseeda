import {
  AddPartSlot,
  useAddableParts
} from "~/components/editor/invoice-add-part";
import { InvoiceDateField } from "~/components/editor/invoice-date-field";
import { InvoiceInput } from "~/components/editor/invoice-input";
import { RemoveSectionButton } from "~/components/editor/invoice-optional-section";
import {
  DOCUMENT_TYPE_DEFAULTS,
  DOCUMENT_TYPE_ROWS
} from "~/consts/document-types";
import { useFontLoads } from "~/hooks/use-font-loads";
import { useIsPreview, useShownSections } from "~/hooks/use-shown-sections";
import { cn } from "~/lib/utils";
import {
  useDetailsSlice,
  useDocumentType,
  usePaperSize,
  usePrintedLanguage,
  useSectionsSlice,
  useTheme
} from "~/stores/invoice-selectors";
import type {
  DocumentType,
  InvoiceDetailRow,
  InvoiceSectionKey
} from "~/types";
import { buildDetailRows } from "~/utils/build-invoice-view-model";
import { getDetailLabelWidth } from "~/utils/detail-label-width";
import { formatServicePeriod } from "~/utils/format-invoice-date";
import { getRoleSettings } from "~/utils/get-role-settings";
import { getTextStyles } from "~/utils/get-text-styles";
import { measureTextWidth } from "~/utils/measure-text-width";
import { getTintColour } from "~/utils/muted-colour";
import {
  dueDateForNewInvoiceDate,
  getPaymentTermsOptions
} from "~/utils/payment-terms";
import { PX_PER_PT } from "~/utils/pdf-styles";
import { hasText } from "~/utils/section-visibility";

// The number and due date are named for the document's type, so an emptied
// "Valid until" on a quote suggests that, not "Due date".
export function buildDetailPlaceholders(
  documentType: DocumentType
): Record<InvoiceDetailRow["id"], { label: string; value: string }> {
  const { labels } = DOCUMENT_TYPE_DEFAULTS[documentType];

  return {
    number: { label: labels.invoiceNumber, value: "########" },
    refersTo: {
      label: "Refers to invoice",
      value: "Add the invoice's number and date"
    },
    poNumber: { label: "PO number", value: "Add a PO / reference" },
    invoiceDate: { label: "Date", value: "Pick a date" },
    supplyDate: { label: "Date of supply", value: "Pick the supply date" },
    dueDate: {
      label: labels.paymentDue,
      value: documentType === "invoice" ? "Pick a due date" : "Pick a date"
    },
    paidBy: { label: "Paid by", value: "Card, bank transfer, cash" },
    servicePeriod: { label: "Service period", value: "Pick the period" }
  };
}

// The rows that are a section of their own, hidden with their own ×.
export const DETAIL_ROW_SECTIONS: Partial<
  Record<InvoiceDetailRow["id"], { key: InvoiceSectionKey; name: string }>
> = {
  poNumber: { key: "poNumber", name: "PO number" },
  supplyDate: { key: "supplyDate", name: "date of supply" },
  servicePeriod: { key: "servicePeriod", name: "service period" }
};

// The details rows as the page shows them: Preview leaves out an empty
// "Refers to invoice" or "Paid by", as the PDF does. The phone's form lists
// the same rows.
export function useDetailRows() {
  const {
    number,
    refersTo,
    poNumber,
    invoiceDate,
    supplyDate,
    dueDate,
    paidBy,
    servicePeriod,
    dateFormat,
    labels
  } = useDetailsSlice();
  const sections = useShownSections();
  const isPreview = useIsPreview();
  const documentType = useDocumentType();
  const language = usePrintedLanguage();

  return buildDetailRows({
    documentType,
    labels,
    number,
    refersTo,
    poNumber,
    invoiceDate,
    supplyDate,
    dueDate,
    paidBy,
    servicePeriod,
    sections,
    dateFormat,
    language
  }).filter(
    row =>
      (row.id !== "refersTo" && row.id !== "paidBy") ||
      !isPreview ||
      hasText(row.value)
  );
}

// In rows, each label sits left of its value in a column as wide as the
// widest; stacked, each label sits over its value; in a strip, the stacked
// details run across the page, four to a line, on a wash of the text colour.
export function InvoiceDetails({
  arrangement = "rows"
}: {
  arrangement?: "rows" | "stacked" | "strip";
}) {
  // Measured text changes when a font loads, which nothing here reads, so the
  // compiler mustn't keep a width measured in the fallback.
  "use no memo";

  useFontLoads();

  const stacked = arrangement !== "rows";

  const documentType = useDocumentType();
  const placeholders = buildDetailPlaceholders(documentType);
  const addableParts = useAddableParts("details");
  const rows = useDetailRows();
  const theme = useTheme();
  const paperSize = usePaperSize();
  const isPreview = useIsPreview();
  const labelStyle = getTextStyles({
    settings: getRoleSettings(theme, "detailLabel")
  });
  // As the PDF sizes them, a blank label measuring as its placeholder while
  // editing.
  const labelWidth =
    getDetailLabelWidth({
      labels: rows.map(row =>
        isPreview ? row.label : row.label || placeholders[row.id].label
      ),
      paperSize,
      measure: label => measureTextWidth(label, labelStyle) / PX_PER_PT
    }) * PX_PER_PT;

  return (
    <div
      data-field-area="details"
      className={cn(
        arrangement === "strip"
          ? "grid grid-cols-4 gap-x-4 gap-y-3 rounded-lg px-4 py-3"
          : "flex flex-col",
        arrangement === "stacked" && "w-full gap-3"
      )}
      style={
        arrangement === "strip"
          ? { backgroundColor: getTintColour(theme.textColor, "soft") }
          : undefined
      }
    >
      {rows.map(row => (
        <DetailRow
          key={row.id}
          row={row}
          placeholders={placeholders[row.id]}
          labelWidth={stacked ? null : labelWidth}
        />
      ))}
      <AddPartSlot
        areaName="details"
        parts={addableParts}
        className={cn("-mx-1 mt-1", arrangement === "strip" && "self-end")}
      />
    </div>
  );
}

// What a details row changes: its value (a date carrying the due date along),
// its label, and the payment terms its due date offers. The phone's form
// edits a row through the same.
export function useDetailRowActions(row: InvoiceDetailRow) {
  const {
    invoiceDate,
    supplyDate,
    dueDate,
    servicePeriod,
    setNumber,
    setRefersTo,
    setPoNumber,
    setInvoiceDate,
    setSupplyDate,
    setDueDate,
    setPaidBy,
    setServicePeriod,
    setLabels
  } = useDetailsSlice();
  const documentType = useDocumentType();
  const setValue = {
    number: setNumber,
    refersTo: setRefersTo,
    poNumber: setPoNumber,
    invoiceDate: setInvoiceDate,
    supplyDate: setSupplyDate,
    dueDate: setDueDate,
    paidBy: setPaidBy,
    servicePeriod: setServicePeriod
  }[row.id];
  const dateValues = { invoiceDate, supplyDate, dueDate, servicePeriod };
  // Net 7 to 60 count from the issue date; a receipt or a credit note has no
  // terms to offer.
  const presets =
    row.id === "dueDate" && DOCUMENT_TYPE_ROWS[documentType].paymentTerms
      ? getPaymentTermsOptions(invoiceDate, dueDate).map(option => ({
          label: option.label,
          value: option.dueDate,
          isSelected: option.isSelected
        }))
      : [];

  // Moving the invoice date carries a Net 7/14/30/60 due date along with it.
  function selectDate(isoDate: string) {
    if (row.id !== "invoiceDate") {
      setValue(isoDate);

      return;
    }

    const nextDueDate = dueDateForNewInvoiceDate({
      invoiceDate,
      dueDate,
      nextInvoiceDate: isoDate
    });

    setInvoiceDate(isoDate);
    if (nextDueDate) setDueDate(nextDueDate);
  }

  return {
    setValue,
    selectDate,
    setLabel: (value: string) =>
      setLabels(prev => ({ ...prev, [row.labelKey]: value })),
    presets,
    dateValue:
      row.id === "invoiceDate" ||
      row.id === "supplyDate" ||
      row.id === "dueDate" ||
      row.id === "servicePeriod"
        ? dateValues[row.id]
        : null
  };
}

function DetailRow({
  row,
  placeholders,
  labelWidth
}: {
  row: InvoiceDetailRow;
  placeholders: { label: string; value: string };
  // Null when the label sits over its value.
  labelWidth: number | null;
}) {
  const { setSection } = useSectionsSlice();
  const theme = useTheme();
  const isPreview = useIsPreview();
  const { setValue, selectDate, setLabel, presets, dateValue } =
    useDetailRowActions(row);
  const section = DETAIL_ROW_SECTIONS[row.id];
  const labelSettings = getRoleSettings(theme, "detailLabel");
  const labelStyle = getTextStyles({ settings: labelSettings });
  const valueStyle = getTextStyles({
    settings: getRoleSettings(theme, "detailValue")
  });
  const isStacked = labelWidth === null;
  const isLabelRight = labelSettings.align === "right";

  return (
    <div
      className={cn(
        "group/optional relative flex",
        isStacked ? "flex-col" : "items-center"
      )}
    >
      {section && (
        <RemoveSectionButton
          label={`Hide ${section.name}`}
          onClick={() => setSection(section.key, false)}
          className={cn(
            "absolute",
            // Stacked, the row is a cell with others beside it, so the button
            // stays inside it: on the label's line, at the end the label
            // doesn't start from.
            isStacked
              ? ["-top-1", isLabelRight ? "left-0" : "right-0"]
              : "top-1/2 right-full mr-1 -translate-y-1/2"
          )}
        />
      )}
      <div
        className={cn(
          "flex shrink-0 items-center",
          // Room for the button, which takes clicks even while it's unseen.
          isStacked && section && !isPreview && (isLabelRight ? "pl-7" : "pr-7")
        )}
        style={{ ...labelStyle, width: labelWidth ?? undefined }}
      >
        <InvoiceInput
          aria-label={`${placeholders.label} field label`}
          data-field={`labels.${row.labelKey}`}
          value={row.label}
          onChange={setLabel}
          className="leading-paper-row h-[unset]! w-full py-0"
          style={labelStyle}
          placeholder={placeholders.label}
        />
      </div>
      {dateValue !== null ? (
        <InvoiceDateField
          value={dateValue}
          label={row.label.trim() || placeholders.label}
          placeholder={placeholders.value}
          style={valueStyle}
          allowsRange={row.id === "supplyDate" || row.id === "servicePeriod"}
          formatValue={
            row.id === "servicePeriod" ? formatServicePeriod : undefined
          }
          presets={presets}
          onSelect={selectDate}
        />
      ) : (
        <InvoiceInput
          id={row.id === "number" ? "invoice-field-details" : undefined}
          aria-label={row.label || placeholders.label}
          data-field={row.id}
          value={row.value}
          onChange={setValue}
          wrapsInPreview
          className="leading-paper-row h-[unset]! w-full py-0"
          style={valueStyle}
          placeholder={placeholders.value}
        />
      )}
    </div>
  );
}
