import {
  IconAdjustmentsHorizontal,
  IconSortAscending,
  IconSortDescending
} from "@tabler/icons-react";
import { isEqual } from "lodash-es";
import type { ReactNode } from "react";
import { SegmentedControl } from "~/components/editor/shell/inspector/inspector-controls";
import { Button } from "~/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from "~/components/ui/popover";
import { NativeSelect } from "~/components/ui/select";
import { getCurrencyMarker } from "~/consts/currencies";
import { DOCUMENT_TYPE_NAMES } from "~/consts/document-types";
import type { InvoiceDocument, InvoiceFont, InvoiceLibraryView } from "~/types";
import {
  countActiveFilters,
  DEFAULT_LIBRARY_VIEW,
  isSameClient,
  LIBRARY_DATE_RANGES,
  LIBRARY_GROUPS,
  LIBRARY_SORTS,
  listClients,
  listCurrencies,
  listDocumentTypes
} from "~/utils/invoice-library";

// The currency filter is a native select, drawn in the system's font, which
// has far more symbols than any invoice font. Inter's coverage, the widest,
// stands in for it, so only a symbol almost no font has (the Riyal sign, the
// Arabic-script Dirham) reads as its code.
const LIBRARY_FONT: InvoiceFont = "inter";

const fieldClassName =
  "bg-muted dark:bg-muted dark:hover:bg-muted hover:border-input focus-visible:border-ring text-foreground h-8 w-full min-w-0 rounded-md border border-transparent pr-7 pl-2 text-[13px] outline-none max-md:h-11 max-md:pl-3 max-md:text-base max-md:leading-11";

// Sort, group and filter for a saved-invoice list, behind one button with a
// badge counting the filters that are on. The Type and Currency filters only
// show once the library holds more than one, or one is chosen.
export function LibraryViewOptions({
  view,
  onViewChange,
  invoices
}: {
  view: InvoiceLibraryView;
  onViewChange: (view: InvoiceLibraryView) => void;
  invoices: InvoiceDocument[];
}) {
  const activeFilters = countActiveFilters(view);
  // A filter stays listed after its last invoice changes, so it still shows
  // what it is set to and can be cleared.
  const listedClients = listClients(invoices);
  // The chosen client may be stored in other capitals than it's listed in.
  const chosenClient =
    listedClients.find(
      client => view.client !== null && isSameClient(client, view.client)
    ) ?? view.client;
  const clients = withChosen(listedClients, chosenClient);
  const currencies = withChosen(listCurrencies(invoices), view.currency);
  const documentTypes = withChosen(
    listDocumentTypes(invoices),
    view.documentType
  );
  const isDefault = isEqual(view, DEFAULT_LIBRARY_VIEW);

  function update(changes: Partial<InvoiceLibraryView>) {
    onViewChange({ ...view, ...changes });
  }

  return (
    <Popover>
      <PopoverTrigger
        aria-label={
          activeFilters > 0
            ? `View options, ${activeFilters} filter${activeFilters === 1 ? "" : "s"} on`
            : "View options"
        }
        title="Sort, group and filter"
        className="bg-muted text-muted-foreground hover:text-foreground aria-expanded:text-foreground focus-visible:ring-ring relative flex size-8 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-1 max-md:size-11"
      >
        <IconAdjustmentsHorizontal
          aria-hidden="true"
          className="size-4 max-md:size-5"
        />
        {activeFilters > 0 && (
          <span
            aria-hidden="true"
            className="bg-ring absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full text-[10px] font-semibold text-white tabular-nums"
          >
            {activeFilters}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent
        aria-label="View options"
        align="start"
        className="w-64 gap-3 p-3 max-md:w-[min(20rem,calc(100vw-2rem))] max-md:gap-5 max-md:p-4"
      >
        <OptionGroup label="Sort by" htmlFor="library-sort">
          <div className="flex items-center gap-1.5">
            <NativeSelect
              id="library-sort"
              value={view.sort}
              onChange={event => {
                const sort = LIBRARY_SORTS.find(
                  option => option.value === event.target.value
                );

                if (sort) {
                  update({
                    sort: sort.value,
                    direction: sort.defaultDirection
                  });
                }
              }}
              className={fieldClassName}
            >
              {LIBRARY_SORTS.map(option => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
            <button
              type="button"
              aria-label={
                view.direction === "asc"
                  ? "Ascending, switch to descending"
                  : "Descending, switch to ascending"
              }
              title={view.direction === "asc" ? "Ascending" : "Descending"}
              onClick={() =>
                update({ direction: view.direction === "asc" ? "desc" : "asc" })
              }
              className="bg-muted text-muted-foreground hover:text-foreground focus-visible:ring-ring flex size-8 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-1 max-md:size-11"
            >
              {view.direction === "asc" ? (
                <IconSortAscending
                  aria-hidden="true"
                  className="size-4 max-md:size-5"
                />
              ) : (
                <IconSortDescending
                  aria-hidden="true"
                  className="size-4 max-md:size-5"
                />
              )}
            </button>
          </div>
        </OptionGroup>
        <OptionGroup label="Group by">
          <SegmentedControl
            label="Group by"
            value={view.group}
            options={LIBRARY_GROUPS}
            onChange={group => update({ group })}
          />
        </OptionGroup>
        <div className="border-border -mx-3 border-t" />
        {(documentTypes.length > 1 || view.documentType !== null) && (
          <OptionGroup label="Type" htmlFor="library-type">
            <NativeSelect
              id="library-type"
              value={view.documentType ?? ""}
              onChange={event =>
                update({
                  documentType:
                    documentTypes.find(
                      documentType => documentType === event.target.value
                    ) ?? null
                })
              }
              className={fieldClassName}
            >
              <option value="">Any type</option>
              {documentTypes.map(documentType => (
                <option key={documentType} value={documentType}>
                  {DOCUMENT_TYPE_NAMES[documentType]}
                </option>
              ))}
            </NativeSelect>
          </OptionGroup>
        )}
        <OptionGroup label="Invoice date" htmlFor="library-date">
          <NativeSelect
            id="library-date"
            value={view.dateRange}
            onChange={event => {
              const range = LIBRARY_DATE_RANGES.find(
                option => option.value === event.target.value
              );

              if (range) update({ dateRange: range.value });
            }}
            className={fieldClassName}
          >
            {LIBRARY_DATE_RANGES.map(option => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </NativeSelect>
        </OptionGroup>
        <OptionGroup label="Client" htmlFor="library-client">
          <NativeSelect
            id="library-client"
            value={chosenClient ?? ""}
            onChange={event => update({ client: event.target.value || null })}
            className={fieldClassName}
          >
            <option value="">Any client</option>
            {clients.map(client => (
              <option key={client} value={client}>
                {client}
              </option>
            ))}
          </NativeSelect>
        </OptionGroup>
        {(currencies.length > 1 || view.currency !== null) && (
          <OptionGroup label="Currency" htmlFor="library-currency">
            <NativeSelect
              id="library-currency"
              value={view.currency ?? ""}
              onChange={event =>
                update({ currency: event.target.value || null })
              }
              className={fieldClassName}
            >
              <option value="">Any currency</option>
              {currencies.map(currency => (
                <option key={currency} value={currency}>
                  {getCurrencyMarker({
                    currency,
                    currencyCode: "",
                    font: LIBRARY_FONT
                  })}
                </option>
              ))}
            </NativeSelect>
          </OptionGroup>
        )}
        <Button
          variant="ghost"
          size="sm"
          disabled={isDefault}
          onClick={() => onViewChange(DEFAULT_LIBRARY_VIEW)}
          className="text-muted-foreground -mx-1 w-fit max-md:h-11 max-md:text-base"
        >
          Reset to default
        </Button>
      </PopoverContent>
    </Popover>
  );
}

function OptionGroup({
  label,
  htmlFor,
  children
}: {
  label: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5 max-md:gap-2">
      <label
        htmlFor={htmlFor}
        className="text-muted-foreground max-md:text-foreground text-xs font-medium max-md:text-base/6"
      >
        {label}
      </label>
      {children}
    </div>
  );
}

function withChosen<TOption extends string>(
  options: TOption[],
  chosen: TOption | null
) {
  return chosen !== null && !options.includes(chosen)
    ? [chosen, ...options]
    : options;
}
