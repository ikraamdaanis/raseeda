import type { ComponentProps, FocusEvent } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { InvoiceInput } from "~/components/editor/invoice-input";
import type { MoneyFormat } from "~/types";
import {
  formatDecimalDraft,
  normalizeDecimalInput,
  parseDecimalDraft
} from "~/utils/decimal-input";
import {
  MAX_TYPED_NUMBER,
  formatPlainNumber,
  toPlainString
} from "~/utils/format-number";

// A number typed into the editor. While focused it keeps the draft as typed
// ("5," on a 1.234,56 invoice, "5." on a 1,234.56 one), read in the invoice's
// number format with `normalizeDecimalInput`, and stores the number it stands for
// with every keystroke. At rest, and whenever the number changes from outside
// (another invoice, a template, undo), it shows the stored value: `display`
// when given, else the plain figure.
//
// `value` undefined is an empty field; with `onClear`, clearing the field
// calls it instead of storing 0 (a line's rate going back on the invoice's).
// `showMarker` keeps the currency beside the draft as it's typed. A `min` of 0
// or more drops a typed minus, and anything outside `min` to `max` is clamped;
// with neither, a figure stops at `MAX_TYPED_NUMBER` either side of zero,
// past which it couldn't be held to the cent.
// `significant` lets a figure under 1 keep `decimals` digits after the zeros
// it starts with (an exchange rate of 0.0000393).
export function useNumberField({
  value,
  onChange,
  onClear,
  money,
  decimals,
  min = -MAX_TYPED_NUMBER,
  max = MAX_TYPED_NUMBER,
  display,
  showMarker = false,
  significant = false
}: {
  value: number | undefined;
  onChange: (value: number) => void;
  onClear?: () => void;
  money: MoneyFormat;
  decimals: number;
  min?: number;
  max?: number;
  display?: string;
  showMarker?: boolean;
  significant?: boolean;
}) {
  // Null while the field isn't focused, when it shows the stored value.
  const [draft, setDraft] = useState<string | null>(null);
  // The field just focused, whose figure is selected once the draft shows.
  const toSelect = useRef<HTMLInputElement | null>(null);
  const format = { numberFormat: money.numberFormat, decimals, significant };

  // The draft takes the shown value's place as the field is focused, which
  // drops any selection, so the figure is selected after that render, before
  // the next key is read.
  useLayoutEffect(() => {
    if (!toSelect.current) return;

    selectAll(toSelect.current);
    toSelect.current = null;
  });

  // While typing, the draft already stands for the stored number ("5." is 5),
  // so it's left alone; a number changed from outside replaces it.
  useEffect(() => {
    setDraft(previous =>
      previous === null || parseDecimalDraft(previous) === (value ?? 0)
        ? previous
        : toDraft(value)
    );
  }, [value]);

  function handleChange(text: string) {
    // The marker goes first: one with a dot in it (the dirham "د.إ", a custom
    // "Rs.") would otherwise survive as a stray decimal point.
    const typed = showMarker ? text.replace(money.marker, "") : text;
    const normalized = normalizeDecimalInput(typed, format);
    let next = min >= 0 ? normalized.replace("-", "") : normalized;
    const number = parseDecimalDraft(next);

    if (number > max) next = String(max);
    if (number < min) next = String(min);

    setDraft(next);

    if (next === "" && onClear) {
      onClear();

      return;
    }

    onChange(parseDecimalDraft(next));
  }

  function getShownValue() {
    if (draft === null) {
      return display ?? formatPlainNumber(toDraft(value), money.numberFormat);
    }

    return showMarker
      ? formatDecimalDraft(draft, money)
      : formatPlainNumber(draft, money.numberFormat);
  }

  return {
    value: getShownValue(),
    onChange: handleChange,
    // A field focused has its figure selected, so typing replaces it rather
    // than adding to it: a click into a new line's quantity of 1 and a typed
    // 2 gives 2, not 21 (issue #254).
    onFocus: (event: FocusEvent<HTMLInputElement>) => {
      toSelect.current = event.currentTarget;
      setDraft(toDraft(value));
      keepSelectedOnClick(event.currentTarget);
    },
    onBlur: () => setDraft(null)
  };
}

function toDraft(value: number | undefined) {
  return value === undefined ? "" : toPlainString(value);
}

function selectAll(input: HTMLInputElement) {
  input.setSelectionRange(0, input.value.length);
}

// The click that focused a field puts the caret where it landed, after the
// figure was selected, so its mouseup selects the figure again. The field is
// :active while that press is held; focused from the keyboard it isn't, and
// a later click places the caret as usual.
function keepSelectedOnClick(input: HTMLInputElement) {
  if (!input.matches(":active")) return;

  function reselect(event: MouseEvent) {
    event.preventDefault();
    selectAll(input);
  }

  input.addEventListener("mouseup", reselect, { once: true });
  input.addEventListener(
    "blur",
    () => input.removeEventListener("mouseup", reselect),
    { once: true }
  );
}

// A number field on the page, an `InvoiceInput` driven by `useNumberField`.
export function NumberField({
  value,
  onChange,
  onClear,
  money,
  decimals,
  min,
  max,
  display,
  showMarker,
  significant,
  ...props
}: Omit<
  ComponentProps<typeof InvoiceInput>,
  "value" | "onChange" | "onFocus" | "onBlur"
> &
  Parameters<typeof useNumberField>[0]) {
  const field = useNumberField({
    value,
    onChange,
    onClear,
    money,
    decimals,
    min,
    max,
    display,
    showMarker,
    significant
  });

  return <InvoiceInput {...props} {...field} />;
}
