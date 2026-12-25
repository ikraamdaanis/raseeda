import { IconPlus, IconX } from "@tabler/icons-react";
import type { CSSProperties, ReactNode } from "react";
import { useId, useState } from "react";
import { flushSync } from "react-dom";
import { CustomCurrencyDialog } from "~/components/dialogs/custom-currency-dialog";
import { useExchangeRateField } from "~/components/editor/invoice-exchange-rate";
import {
  InspectorSwitch,
  inspectorFieldClassName
} from "~/components/editor/shell/inspector/inspector-controls";
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from "~/components/ui/popover";
import { NativeSelect } from "~/components/ui/select";
import {
  currencyOptions,
  findPresetCurrency,
  getCurrencyCodeForSymbol,
  getCurrencyMarker,
  normalizeCurrency,
  resolveCurrencyCode
} from "~/consts/currencies";
import { useCurrencyConversion } from "~/hooks/use-currency-conversion";
import { useSecondCurrency } from "~/hooks/use-second-currency";
import { useIsPreview } from "~/hooks/use-shown-sections";
import { cn } from "~/lib/utils";
import {
  useCurrencyConversionSlice,
  useCurrencySlice,
  useTheme
} from "~/stores/invoice-selectors";
import { isSameCurrency } from "~/utils/currency-conversion";

const CUSTOM_CURRENCY = "__custom";
export const SECOND_CURRENCY_ID = "total-second-currency";

const linkClassName =
  "text-muted-foreground hover:text-foreground focus-visible:ring-ring relative -mx-1 flex h-6 w-fit items-center gap-1 rounded-md px-1 text-xs outline-none focus-visible:ring-1 pointer-coarse:h-11";

// How the currency rows look in the inspector's popover; the phone's form
// passes its own.
const POPOVER_CLASS_NAMES = {
  field: inspectorFieldClassName,
  label: "text-muted-foreground text-xs",
  action: linkClassName
};

/**
 * The total as it prints. In Edit mode it opens the invoice's currency, and
 * the second currency every amount is also shown in; a custom one is typed in
 * a dialog, which outlives the popover closing behind it.
 */
export function InvoiceTotalCurrency({
  value,
  isEmphasised,
  style
}: {
  value: string;
  isEmphasised: boolean;
  style: CSSProperties;
}) {
  const isPreview = useIsPreview();
  const [open, setOpen] = useState(false);
  const [customFor, setCustomFor] = useState<"currency" | "second" | null>(
    null
  );
  const valueClassName = cn(
    "text-right whitespace-nowrap",
    isEmphasised && "font-bold"
  );

  function handleCustom(target: "currency" | "second") {
    setOpen(false);
    setCustomFor(target);
  }

  if (isPreview) {
    return (
      <span data-testid="total-value" className={valueClassName} style={style}>
        {value}
      </span>
    );
  }

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          aria-label={`${value}, change currency`}
          className={cn(
            valueClassName,
            "rounded-surface hover:bg-brand-50 aria-expanded:bg-brand-50 focus-visible:border-brand-500 relative -mx-px border border-transparent outline-none pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:inset-y-[calc((100%-2.75rem)/2)]"
          )}
          style={style}
        >
          <span data-testid="total-value">{value}</span>
        </PopoverTrigger>
        <PopoverContent aria-label="Currency" align="end" className="gap-3 p-3">
          <CurrencyRows onCustom={handleCustom} />
        </PopoverContent>
      </Popover>
      <CustomCurrency
        customFor={customFor}
        onClose={() => setCustomFor(null)}
      />
    </>
  );
}

/**
 * The invoice's currency, or the second currency, on its own, for the phone's
 * form, which shows the first with the details and the second with the
 * totals; there's no popover to close before the custom currency dialog opens.
 */
export function CurrencyControls({
  part,
  classNames
}: {
  part: "currency" | "second";
  classNames: { field: string; label: string; action?: string };
}) {
  const [customFor, setCustomFor] = useState<"currency" | "second" | null>(
    null
  );

  return (
    <>
      {part === "currency" ? (
        <InvoiceCurrencySelect
          onCustom={() => setCustomFor("currency")}
          classNames={classNames}
        />
      ) : (
        <SecondCurrencyRows
          onCustom={() => setCustomFor("second")}
          classNames={classNames}
        />
      )}
      <CustomCurrency
        customFor={customFor}
        onClose={() => setCustomFor(null)}
      />
    </>
  );
}

// The dialog a custom currency is typed in, for the invoice's currency or the
// second one, never the same as the other.
function CustomCurrency({
  customFor,
  onClose
}: {
  customFor: "currency" | "second" | null;
  onClose: () => void;
}) {
  const { currency, currencyCode, setCurrency } = useCurrencySlice();
  const { currencyConversion, setSecondCurrency } =
    useCurrencyConversionSlice();
  // The currency being typed stays set while the dialog fades, so its title
  // and fields don't switch to the other currency's on the way out.
  const [shownFor, setShownFor] = useState(customFor);

  if (customFor !== null && customFor !== shownFor) setShownFor(customFor);

  const custom =
    shownFor === "second"
      ? {
          symbol: currencyConversion.currency,
          code: currencyConversion.currencyCode,
          exclude: { currency, currencyCode },
          onSubmit: setSecondCurrency
        }
      : {
          symbol: currency,
          code: currencyCode,
          exclude: undefined,
          onSubmit: setCurrency
        };
  const isCustom = !findPresetCurrency({
    currency: custom.symbol,
    currencyCode: custom.code
  });

  return (
    <CustomCurrencyDialog
      open={customFor !== null}
      onOpenChange={isOpen => {
        if (!isOpen) onClose();
      }}
      currentSymbol={isCustom ? normalizeCurrency(custom.symbol) : ""}
      currentCode={isCustom ? custom.code : ""}
      title={shownFor === "second" ? "Custom second currency" : undefined}
      isTaken={(symbol, code) =>
        custom.exclude !== undefined &&
        isSameCurrency(custom.exclude, {
          currency: symbol,
          currencyCode: code
        })
      }
      onSubmit={custom.onSubmit}
    />
  );
}

// The currency, then the second one the amounts are also shown in and its
// rate, as the total's popover lists them.
function CurrencyRows({
  onCustom
}: {
  onCustom: (target: "currency" | "second") => void;
}) {
  return (
    <>
      <InvoiceCurrencySelect
        onCustom={() => onCustom("currency")}
        classNames={POPOVER_CLASS_NAMES}
      />
      <SecondCurrencyRows
        onCustom={() => onCustom("second")}
        classNames={POPOVER_CLASS_NAMES}
      >
        <ExchangeRateRows />
      </SecondCurrencyRows>
    </>
  );
}

// The rate the second currency is worked out at, and whether its line prints
// under the totals: with the line off, this is where the rate is set.
function ExchangeRateRows() {
  const conversion = useCurrencyConversion();
  const { currencyConversion, setCurrencyConversion } =
    useCurrencyConversionSlice();
  const { onChange, ...rateInput } = useExchangeRateField();
  const rateId = useId();

  if (!conversion) return null;

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={rateId} className={POPOVER_CLASS_NAMES.label}>
          {`Rate, ${conversion.toCode} per 1 ${conversion.fromCode}`}
        </label>
        <input
          id={rateId}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          data-field="currencyConversion.rate"
          {...rateInput}
          onChange={event => onChange(event.target.value)}
          className={cn(POPOVER_CLASS_NAMES.field, "tabular-nums")}
        />
      </div>
      <div className="flex flex-col gap-1">
        <InspectorSwitch
          label="Show the rate under the totals"
          checked={currencyConversion.showRate}
          onCheckedChange={showRate =>
            setCurrencyConversion(prev => ({ ...prev, showRate }))
          }
        />
        {!currencyConversion.showRate && (
          <p className="text-muted-foreground text-xs text-pretty">
            Tax invoices usually have to show it.
          </p>
        )}
      </div>
    </>
  );
}

function InvoiceCurrencySelect({
  onCustom,
  classNames
}: {
  onCustom: () => void;
  classNames: { field: string; label: string };
}) {
  const { currency, currencyCode, setCurrency } = useCurrencySlice();

  return (
    <CurrencySelect
      id="total-currency"
      label="Currency"
      currency={currency}
      currencyCode={currencyCode}
      onChange={setCurrency}
      onCustom={onCustom}
      classNames={classNames}
    />
  );
}

// The second currency every amount is also shown in (never the invoice's): a
// quiet link until one is added, then its own picker, anything passed to go
// with it, and a way to remove it. Focus follows, to the new picker or back to
// the link.
function SecondCurrencyRows({
  onCustom,
  classNames,
  children
}: {
  onCustom: () => void;
  classNames: { field: string; label: string; action?: string };
  children?: ReactNode;
}) {
  const { currency, currencyCode } = useCurrencySlice();
  const { currencyConversion, setSecondCurrency } =
    useCurrencyConversionSlice();
  const secondCurrency = useSecondCurrency();
  const addButtonId = useId();

  function handleAdd() {
    flushSync(secondCurrency.add);
    document.getElementById(SECOND_CURRENCY_ID)?.focus();
  }

  function handleRemove() {
    flushSync(secondCurrency.remove);
    document.getElementById(addButtonId)?.focus();
  }

  return secondCurrency.isOn ? (
    <div className={cn("flex flex-col", children ? "gap-3" : "gap-1")}>
      <CurrencySelect
        id={SECOND_CURRENCY_ID}
        label="Also show in"
        currency={currencyConversion.currency}
        currencyCode={currencyConversion.currencyCode}
        exclude={{ currency, currencyCode }}
        onChange={setSecondCurrency}
        onCustom={onCustom}
        classNames={classNames}
      />
      {children}
      <button
        type="button"
        onClick={handleRemove}
        className={classNames.action}
      >
        <IconX aria-hidden="true" className="size-3.5 shrink-0" />
        Remove second currency
      </button>
    </div>
  ) : (
    <button
      id={addButtonId}
      type="button"
      onClick={handleAdd}
      className={classNames.action}
    >
      <IconPlus aria-hidden="true" className="size-3.5 shrink-0" />
      Add second currency
    </button>
  );
}

function CurrencySelect({
  id,
  label,
  currency,
  currencyCode,
  exclude,
  onChange,
  onCustom,
  classNames
}: {
  id: string;
  label: string;
  currency: string;
  currencyCode: string;
  exclude?: { currency: string; currencyCode: string };
  onChange: (symbol: string, code: string) => void;
  onCustom: () => void;
  classNames: { field: string; label: string };
}) {
  const { font } = useTheme();
  // A preset's symbol under another code ("$" in AUD) is a custom currency.
  const preset = findPresetCurrency({ currency, currencyCode });
  const symbol = normalizeCurrency(currency);
  // A custom currency is named by its symbol, with its code where the symbol
  // is also a preset's and wouldn't say which currency it is: "$ AUD".
  const customName = currencyOptions.some(option => option.symbol === symbol)
    ? `${symbol} ${resolveCurrencyCode({ currency, currencyCode })}`
    : symbol;
  // The selected preset stays listed even when excluded, so the select never
  // shows a currency the invoice doesn't have.
  const options = currencyOptions.filter(
    option =>
      option === preset ||
      !exclude ||
      !isSameCurrency(exclude, {
        currency: option.symbol,
        currencyCode: option.code
      })
  );

  // A preset stores its symbol and its default ISO code together, so a bare
  // "$" still carries an explicit code the user can override.
  function handleChange(value: string) {
    if (value === CUSTOM_CURRENCY) {
      onCustom();

      return;
    }

    onChange(value, getCurrencyCodeForSymbol(value));
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={classNames.label}>
        {label}
      </label>
      <NativeSelect
        id={id}
        value={preset ? preset.symbol : CUSTOM_CURRENCY}
        onChange={event => handleChange(event.target.value)}
        className={cn(classNames.field, "pr-7")}
      >
        {options.map(option => (
          <option key={option.symbol} value={option.symbol}>
            {`${getCurrencyMarker({ currency: option.symbol, currencyCode: option.code, font })} ${option.label} · ${option.code}`}
          </option>
        ))}
        <option value={CUSTOM_CURRENCY}>
          {preset ? "Custom…" : `Custom (${customName})`}
        </option>
      </NativeSelect>
    </div>
  );
}
