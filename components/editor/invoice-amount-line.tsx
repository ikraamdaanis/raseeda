import { useShallow } from "zustand/react/shallow";
import { selectInvoiceData, useTheme } from "~/stores/invoice-selectors";
import { useInvoiceStore } from "~/stores/invoice-store";
import { getAmountDue, getAmountDueLine } from "~/utils/amount-due";
import { buildInvoiceViewModel } from "~/utils/build-invoice-view-model";
import { getRoleSettings } from "~/utils/get-role-settings";
import { getTextStyles } from "~/utils/get-text-styles";

// One bold line saying what is owed and when (issue #273), for the layouts
// that lead with it. It repeats the total and the due date, which are changed
// where they print, so there's nothing to type here: a click in the phone's
// Page tab opens the totals.
export function InvoiceAmountLine() {
  const invoice = useInvoiceStore(useShallow(selectInvoiceData));
  const theme = useTheme();
  const line = getAmountDueLine(
    buildInvoiceViewModel(invoice),
    invoice.documentType
  );

  if (!line) return null;

  return (
    <p
      data-field-area="pricing"
      className="mt-8 px-px"
      style={getTextStyles({ settings: getRoleSettings(theme, "amountDue") })}
    >
      {line}
    </p>
  );
}

// What is owed as a block: the total's label, the figure, then the due date.
export function InvoiceAmountBlock() {
  const invoice = useInvoiceStore(useShallow(selectInvoiceData));
  const theme = useTheme();
  const amountDue = getAmountDue(
    buildInvoiceViewModel(invoice),
    invoice.documentType
  );
  const labelStyle = getTextStyles({
    settings: getRoleSettings(theme, "amountDueLabel")
  });

  if (!amountDue) return null;

  return (
    <div data-field-area="pricing" className="flex max-w-full flex-col">
      <p style={labelStyle}>{amountDue.label}</p>
      <p
        className="leading-tight"
        style={getTextStyles({
          settings: getRoleSettings(theme, "amountDue")
        })}
      >
        {amountDue.value}
      </p>
      {amountDue.due && <p style={labelStyle}>{amountDue.due}</p>}
    </div>
  );
}
