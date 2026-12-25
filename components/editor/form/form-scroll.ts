import { flushSync } from "react-dom";

// A field that brings up the on-screen keyboard.
export const TYPING_FIELD_SELECTOR =
  "input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea";

// The phone form's scroller.
function getForm() {
  return document.querySelector<HTMLElement>("[data-phone-form]");
}

// Scrolls the form alone. `scrollIntoView` would also scroll the editor's
// shell, which clips the sheets waiting below the screen, and lift them into
// view.
function scrollFormTo(
  form: HTMLElement,
  element: HTMLElement,
  block: "start" | "center",
  behavior: ScrollBehavior = "instant"
) {
  const rect = element.getBoundingClientRect();
  const offset =
    block === "center" ? Math.max((form.clientHeight - rect.height) / 2, 0) : 0;

  form.scrollTo({
    top: form.scrollTop + rect.top - form.getBoundingClientRect().top - offset,
    behavior
  });
}

/**
 * Adds a part from its + button and slides the form to it, unless it's
 * already in full view: a detail row appears above the buttons that add it,
 * where it's easy to miss. The part is the element that carries its id as
 * `data-form-part`, since adding one can also add fields elsewhere (a second
 * currency's amount on every line); a part the form hasn't marked is the first
 * element that wasn't there before. Reduced motion jumps instead.
 */
export function addAndReveal(partId: string, add: () => void) {
  const form = getForm();
  const before = new Set(form?.querySelectorAll("*") ?? []);

  flushSync(add);

  if (!form) return;

  const added =
    form.querySelector<HTMLElement>(
      `[data-form-part="${CSS.escape(partId)}"]`
    ) ??
    Array.from(form.querySelectorAll<HTMLElement>("*")).find(
      element => !before.has(element)
    );

  if (!added) return;

  // A frame later, once the browser's scroll anchoring has moved the form to
  // keep what was on screen in place, or it would cut the slide short.
  requestAnimationFrame(() => {
    const rect = added.getBoundingClientRect();
    const view = form.getBoundingClientRect();

    if (rect.top >= view.top && rect.bottom <= view.bottom) return;

    const reducesMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    scrollFormTo(
      form,
      added,
      rect.height > view.height / 2 ? "start" : "center",
      reducesMotion ? "instant" : "smooth"
    );
  });
}

/**
 * Opens the form at a part the Page tab was tapped on: the field with the same
 * `data-field` path, else the first field of the part's section the tap named
 * (`data-form-part`), else the part's first field, else just the part,
 * scrolled into view. Run straight after the form renders, inside the tap, so
 * a phone still brings up its keyboard for the focused field.
 */
export function focusFormTarget(target: {
  field?: string;
  area?: string;
  part?: string;
}) {
  const form = getForm();

  if (!form) return;

  const field = target.field
    ? form.querySelector<HTMLElement>(
        `[data-field="${CSS.escape(target.field)}"]`
      )
    : null;
  const part = target.part
    ? form.querySelector<HTMLElement>(
        `[data-form-part="${CSS.escape(target.part)}"]`
      )
    : null;
  const area =
    part ??
    (target.area
      ? form.querySelector<HTMLElement>(
          `[data-field-area="${CSS.escape(target.area)}"]`
        )
      : null);
  const focusable =
    field ??
    area?.querySelector<HTMLElement>(
      `${TYPING_FIELD_SELECTOR}, select, button[aria-haspopup]`
    ) ??
    null;

  if (focusable) {
    focusable.focus({ preventScroll: true });
    scrollFormTo(form, focusable, "center");

    return;
  }

  if (area) scrollFormTo(form, area, "start");
}
