import {
  AddPartSlot,
  useAddableParts
} from "~/components/editor/invoice-add-part";
import { InvoiceSignature } from "~/components/editor/invoice-signature";
import { InvoiceTextSection } from "~/components/editor/invoice-text-section";
import { useShownSections } from "~/hooks/use-shown-sections";
import { useSectionsSlice } from "~/stores/invoice-selectors";

/**
 * The optional sections at the foot of the invoice, in their fixed order, the
 * signature last. Each shows while its section is switched on; the hover "×"
 * beside a label switches it off again, keeping what was typed, and the
 * footer's slot below them adds the ones that are off.
 */
export function InvoiceFooterSections() {
  const { setSection } = useSectionsSlice();
  const sections = useShownSections();
  const addableParts = useAddableParts("footer");

  return (
    <>
      {sections.notes && (
        <div className="mt-6">
          <InvoiceTextSection field="notes" />
        </div>
      )}
      {sections.terms && (
        <div className="mt-6">
          <InvoiceTextSection field="terms" />
        </div>
      )}
      {sections.latePayment && (
        <div className="mt-6">
          <InvoiceTextSection field="latePayment" />
        </div>
      )}
      {sections.signature && (
        <InvoiceSignature onRemove={() => setSection("signature", false)} />
      )}
      <AddPartSlot
        areaName="footer"
        parts={addableParts}
        className="-mx-1 mt-6"
      />
    </>
  );
}
