import { useShallow } from "zustand/react/shallow";
import { selectInvoiceData, useTheme } from "~/stores/invoice-selectors";
import { useInvoiceStore } from "~/stores/invoice-store";
import { getAmountDueLine } from "~/utils/amount-due";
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
  const line = getAmountDueLine(buildInvoiceViewModel(invoice));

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
