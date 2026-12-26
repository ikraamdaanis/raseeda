import { InvoiceInput } from "~/components/editor/invoice-input";
import {
  OptionalSection,
  RemoveSectionButton
} from "~/components/editor/invoice-optional-section";
import { InvoiceTextArea } from "~/components/editor/invoice-textarea";
import { cn } from "~/lib/utils";
import { useSectionsSlice, useTheme } from "~/stores/invoice-selectors";
import { useInvoiceStore } from "~/stores/invoice-store";
import { getRoleSettings } from "~/utils/get-role-settings";
import { getTextStyles } from "~/utils/get-text-styles";

const TEXT_SECTIONS = {
  notes: {
    name: "Notes",
    defaultLabel: "Notes",
    placeholder: "Add any additional notes",
    className: "min-h-[3lh]",
    setter: "setNotes"
  },
  terms: {
    name: "Terms",
    defaultLabel: "Terms and conditions",
    placeholder: "Add terms and conditions",
    className: "min-h-[4lh]",
    setter: "setTerms"
  },
  latePayment: {
    name: "Late payment",
    defaultLabel: "Late payment",
    placeholder: "e.g. A 2% monthly fee applies to overdue balances.",
    className: "min-h-[2lh]",
    setter: "setLatePayment"
  }
} as const;

// A labelled block of text at the foot of the invoice: the notes, the terms
// or the late payment fee.
export function InvoiceTextSection({
  field
}: {
  field: keyof typeof TEXT_SECTIONS;
}) {
  const { name, defaultLabel, placeholder, className, setter } =
    TEXT_SECTIONS[field];
  const section = useInvoiceStore(state => state[field]);
  const setText = useInvoiceStore(state => state[setter]);
  const { setSection } = useSectionsSlice();
  const theme = useTheme();

  return (
    <OptionalSection data-field-area={field}>
      <div className="mb-2 flex items-center gap-1">
        <InvoiceInput
          aria-label={`${name} section label`}
          data-field={`${field}.label`}
          value={section.label}
          className="font-medium"
          onChange={value => setText(prev => ({ ...prev, label: value }))}
          placeholder={defaultLabel}
          style={getTextStyles({
            settings: getRoleSettings(theme, "sectionLabel")
          })}
        />
        <RemoveSectionButton
          label={`Hide ${name.toLowerCase()}`}
          onClick={() => setSection(field, false)}
        />
      </div>
      <InvoiceTextArea
        aria-label={`${section.label || defaultLabel} content`}
        data-field={`${field}.content`}
        value={section.content}
        onChange={value => setText(prev => ({ ...prev, content: value }))}
        className={cn("field-sizing-content w-full", className)}
        style={getTextStyles({
          settings: getRoleSettings(theme, "termsContent")
        })}
        placeholder={placeholder}
      />
    </OptionalSection>
  );
}
