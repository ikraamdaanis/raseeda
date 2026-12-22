import type { RefObject } from "react";
import { useEffect, useLayoutEffect, useRef } from "react";
import { FormDetails } from "~/components/editor/form/form-details";
import { FormDocument } from "~/components/editor/form/form-document";
import { FormFooter } from "~/components/editor/form/form-footer";
import { FormLineItems } from "~/components/editor/form/form-line-items";
import {
  FormClient,
  FormLogo,
  FormSeller,
  FormShipping
} from "~/components/editor/form/form-parties";
import { FormPaymentDetails } from "~/components/editor/form/form-payment";
import { TYPING_FIELD_SELECTOR } from "~/components/editor/form/form-scroll";
import { FormTotals } from "~/components/editor/form/form-totals";
import { useInvoiceDocument } from "~/context/invoice-document-context";

/**
 * The phone's editor (issue #213): the invoice as one long form in the order
 * it prints, over the same store, actions and `data-field` paths as the page,
 * so undo, autosave and suggestions work as they do there. `scrollTopRef`
 * keeps where it was scrolled to while the Page tab shows instead.
 */
export function PhoneForm({
  scrollTopRef
}: {
  scrollTopRef: RefObject<number>;
}) {
  const { status, currentDocumentId } = useInvoiceDocument();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const documentIdRef = useRef(currentDocumentId);
  const canEdit = status === "editing" || status === "unavailable";

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;

    if (!scroller) return;

    scroller.scrollTop = scrollTopRef.current;

    return () => {
      scrollTopRef.current = scroller.scrollTop;
    };
  }, [scrollTopRef]);

  // Another invoice opens at its top, not where the last one was scrolled to.
  useLayoutEffect(() => {
    if (documentIdRef.current === currentDocumentId) return;

    documentIdRef.current = currentDocumentId;
    scrollerRef.current?.scrollTo({ top: 0 });
  }, [currentDocumentId]);

  useRevealAboveKeyboard(scrollerRef);

  // Parts, lines and rows added from here on fade in (`formEnterClassName`);
  // what's on screen as the form opens doesn't. A frame after the first paint,
  // so nothing that's there from the start counts as added.
  useEffect(() => {
    const scroller = scrollerRef.current;
    const frame = requestAnimationFrame(() => {
      if (scroller) scroller.dataset.mounted = "";
    });

    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div
      ref={scrollerRef}
      data-phone-form
      inert={!canEdit}
      className="bg-background min-h-0 flex-1 overflow-y-auto overscroll-contain"
    >
      <form
        aria-label="Invoice"
        onSubmit={event => event.preventDefault()}
        className="bg-border mx-auto flex max-w-xl flex-col gap-px border-b"
      >
        <FormDocument />
        <FormLogo />
        <FormSeller />
        <FormClient />
        <FormShipping />
        <FormDetails />
        <FormLineItems />
        <FormTotals />
        <FormPaymentDetails />
        <FormFooter />
      </form>
    </div>
  );
}

// Keeps a field being typed in clear of the on-screen keyboard. Chrome and
// Firefox shrink the page for it (`interactive-widget=resizes-content`), but
// Safari only shrinks the visual viewport, so the field is scrolled into the
// part of the form still in sight once the keyboard has settled.
function useRevealAboveKeyboard(scrollerRef: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const scroller = scrollerRef.current;
    const viewport = window.visualViewport;

    if (!scroller) return;

    let timer: number | undefined;

    function reveal() {
      const field = document.activeElement;

      if (
        !scroller ||
        !(field instanceof HTMLElement) ||
        !scroller.contains(field) ||
        !field.matches(TYPING_FIELD_SELECTOR)
      ) {
        return;
      }

      const visibleTop = Math.max(
        scroller.getBoundingClientRect().top,
        viewport?.offsetTop ?? 0
      );
      const visibleBottom = viewport
        ? viewport.offsetTop + viewport.height
        : window.innerHeight;
      const rect = field.getBoundingClientRect();
      const margin = 12;

      if (
        rect.top >= visibleTop + margin &&
        rect.bottom <= visibleBottom - margin
      ) {
        return;
      }

      scroller.scrollBy({
        top: rect.top - (visibleTop + (visibleBottom - visibleTop) * 0.25),
        behavior: "smooth"
      });
    }

    function handleFocusIn(event: FocusEvent) {
      if (!(event.target instanceof HTMLElement)) return;
      if (!event.target.matches(TYPING_FIELD_SELECTOR)) return;

      window.clearTimeout(timer);
      // The keyboard slides in over about a third of a second.
      timer = window.setTimeout(reveal, 350);
    }

    scroller.addEventListener("focusin", handleFocusIn);
    viewport?.addEventListener("resize", reveal);

    return () => {
      window.clearTimeout(timer);
      scroller.removeEventListener("focusin", handleFocusIn);
      viewport?.removeEventListener("resize", reveal);
    };
  }, [scrollerRef]);
}
