import { InvoiceInput } from "~/components/editor/invoice-input";
import { DOCUMENT_TYPE_DEFAULTS } from "~/consts/document-types";
import { useIsPreview } from "~/hooks/use-shown-sections";
import { cn } from "~/lib/utils";
import {
  useDocumentType,
  usePrintedLanguage,
  useTheme,
  useTitleSlice
} from "~/stores/invoice-selectors";
import { useInvoiceStore } from "~/stores/invoice-store";
import { getTypeSections } from "~/utils/document-type";
import { getRoleSettings } from "~/utils/get-role-settings";
import { getTextStyles } from "~/utils/get-text-styles";
import { isPaidInFull } from "~/utils/is-paid-in-full";
import { getPrintedWord } from "~/utils/label-preset";

export function InvoiceTitle() {
  const { title, setTitle } = useTitleSlice();
  const theme = useTheme();
  const documentType = useDocumentType();
  const isPreview = useIsPreview();
  const language = usePrintedLanguage();
  // As the PDF reads the switch: a quote or a proforma invoice never shows it.
  const showsPaidStamp = useInvoiceStore(
    state =>
      getTypeSections(state.sections, state.documentType).paidStamp &&
      isPaidInFull(state)
  );

  // The title's field is as wide as what it says: the text is set again,
  // unseen, under the field, so a layout can tell whether the title fits
  // beside something (issue #291). It isn't in the page's text, being drawn
  // by the stylesheet.
  const titleStyle = getTextStyles({
    settings: getRoleSettings(theme, "title")
  });
  const placeholder = DOCUMENT_TYPE_DEFAULTS[documentType].title;

  return (
    <div data-field-area="title" className="flex items-center gap-4">
      <div
        data-sizer={title || (isPreview ? "" : placeholder)}
        className="grid min-w-0 flex-auto grid-cols-[minmax(0,auto)] text-5xl font-semibold after:invisible after:col-start-1 after:row-start-1 after:h-0 after:overflow-hidden after:border after:border-transparent after:whitespace-pre after:content-[attr(data-sizer)]"
        style={titleStyle}
      >
        <InvoiceInput
          id="invoice-field-title"
          aria-label="Invoice title"
          data-field="title"
          value={title}
          onChange={setTitle}
          wrapsInPreview
          className={cn(
            "col-start-1 row-start-1 w-0 min-w-full text-5xl font-semibold",
            // Wrapped in Preview, its lines are spaced as the PDF spaces them.
            isPreview && "leading-[1.2]"
          )}
          style={titleStyle}
          placeholder={placeholder}
        />
      </div>
      {showsPaidStamp && (
        <span
          className="shrink-0 -rotate-6 rounded-md border-2 px-2.5 py-0.5 text-lg font-bold tracking-[0.2em]"
          style={{ borderColor: theme.accent, color: theme.accent }}
        >
          {getPrintedWord("paid", language)}
        </span>
      )}
    </div>
  );
}
