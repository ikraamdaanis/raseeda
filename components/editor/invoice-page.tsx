import type { ReactNode } from "react";
import {
  InvoiceAmountBlock,
  InvoiceAmountLine
} from "~/components/editor/invoice-amount-line";
import { InvoiceClientDetails } from "~/components/editor/invoice-client-details";
import { InvoiceDetails } from "~/components/editor/invoice-details";
import { InvoiceExchangeRate } from "~/components/editor/invoice-exchange-rate";
import { InvoiceFooterSections } from "~/components/editor/invoice-footer-sections";
import { InvoiceImage } from "~/components/editor/invoice-image";
import { InvoiceLineItems } from "~/components/editor/invoice-line-items";
import { InvoicePaymentDetails } from "~/components/editor/invoice-payment-details";
import {
  InvoicePricing,
  InvoiceTotalsSlot
} from "~/components/editor/invoice-pricing";
import { InvoiceSellerDetails } from "~/components/editor/invoice-seller-details";
import { InvoiceShipping } from "~/components/editor/invoice-shipping";
import { InvoiceTitle } from "~/components/editor/invoice-title";
import { useIsPreview } from "~/hooks/use-shown-sections";
import { cn } from "~/lib/utils";
import {
  useLayoutParts,
  useTableColours,
  useTheme
} from "~/stores/invoice-selectors";
import { useInvoiceStore } from "~/stores/invoice-store";
import type { InvoicePartVariants } from "~/types";
import { DETAILS_COLUMN_GAP } from "~/utils/detail-label-width";
import { getTintColour } from "~/utils/muted-colour";
import { PX_PER_PT } from "~/utils/pdf-styles";
import { getPrintedSections } from "~/utils/section-visibility";

// The editor's page, arranged as the invoice's layout says (issue #272): each
// part is drawn in the variant the layout picks. The PDF's twin is
// components/pdf/invoice-generator.tsx; a variant added here is added there.
// The items and the totals share a block, so the totals sit under the table
// whatever the two look like.
export function InvoicePage() {
  const parts = useLayoutParts();
  const Header = HEADERS[parts.header];
  const Parties = PARTIES[parts.parties];
  const Items = ITEMS[parts.items];
  const Totals = TOTALS[parts.totals];
  const Foot = FEET[parts.foot];

  return (
    <>
      <Header />
      <Parties />
      <div className="mt-6 max-w-full">
        <Items />
        <Totals />
      </div>
      <Foot />
    </>
  );
}

function TitleLeftHeader() {
  return (
    <div className="flex flex-row items-start justify-between gap-4">
      <div className="flex w-full flex-col gap-4">
        <InvoiceTitle />
        <InvoiceSellerDetails />
      </div>
      <InvoiceImage />
    </div>
  );
}

// The title over the number and dates, the logo on the right.
function TitleDetailsHeader() {
  return (
    <div className="flex flex-row items-start justify-between gap-4">
      <div className="flex w-full flex-col gap-4">
        <InvoiceTitle />
        <InvoiceDetails />
      </div>
      <InvoiceImage />
    </div>
  );
}

// The logo on the left, the title against the right margin.
function LogoLeftHeader() {
  return (
    <div className="flex flex-row items-center justify-between gap-4">
      <InvoiceImage />
      <div className="min-w-0 flex-1">
        <InvoiceTitle />
      </div>
    </div>
  );
}

// A wash of the accent colour from the page's top and side edges, holding the
// logo, then the title with what is owed beside it, or under it when the two
// don't fit on a line (issue #291).
function BandHeader() {
  const { accent } = useTheme();

  return (
    <div
      className="-mx-[40pt] -mt-[40pt] flex flex-col gap-8 px-[40pt] pt-[40pt] pb-8"
      style={{ backgroundColor: getTintColour(accent) }}
    >
      <div className="self-start empty:hidden">
        <InvoiceImage />
      </div>
      <div className="flex flex-wrap items-end justify-end gap-x-6 gap-y-4">
        <div className="max-w-full min-w-0 flex-auto">
          <InvoiceTitle />
        </div>
        <InvoiceAmountBlock />
      </div>
    </div>
  );
}

// The title with the logo on the right, then the details in a strip across
// the page.
function TitleStripHeader() {
  return (
    <div className="flex flex-col gap-5">
      <TitleOnlyHeader />
      <InvoiceDetails arrangement="strip" />
    </div>
  );
}

// The title with the logo on the right.
function TitleOnlyHeader() {
  return (
    <div className="flex flex-row items-start justify-between gap-4">
      <div className="min-w-0 flex-1">
        <InvoiceTitle />
      </div>
      <InvoiceImage />
    </div>
  );
}

function TwoColumnParties() {
  return (
    <div
      className="mt-2 flex justify-between"
      style={{ gap: DETAILS_COLUMN_GAP * PX_PER_PT }}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <InvoiceClientDetails />
        <InvoiceShipping />
      </div>
      <div className="flex min-w-0 flex-1 flex-col items-start">
        <InvoiceDetails />
      </div>
    </div>
  );
}

// The seller on the left and the client on the right, each under its label,
// then the line saying what is owed.
function SideBySideParties() {
  return (
    <>
      <div
        className="mt-6 flex justify-between"
        style={{ gap: DETAILS_COLUMN_GAP * PX_PER_PT }}
      >
        <div className="flex min-w-0 flex-1 flex-col">
          <InvoiceSellerDetails />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <InvoiceClientDetails />
          <InvoiceShipping />
        </div>
      </div>
      <InvoiceAmountLine />
    </>
  );
}

// The seller, the client and the details, a column each, every detail's
// label over its value.
function ThreeColumnParties() {
  return (
    <div
      className="mt-10 grid grid-cols-3 items-start"
      style={{ columnGap: DETAILS_COLUMN_GAP * PX_PER_PT }}
    >
      <InvoiceSellerDetails />
      <div className="flex min-w-0 flex-col gap-4">
        <InvoiceClientDetails />
        <InvoiceShipping />
      </div>
      <InvoiceDetails arrangement="stacked" />
    </div>
  );
}

// The seller and the client side by side, what is owed against the right
// margin. The two parties keep at least three fifths of the row between
// them, each column wide enough for an everyday email address on one line: a
// figure too long to sit in what they leave drops under them (issue #289).
function PartiesWithAmount() {
  const columnGap = DETAILS_COLUMN_GAP * PX_PER_PT;

  return (
    <div
      className="mt-8 flex flex-wrap items-start justify-end gap-y-4"
      style={{ columnGap }}
    >
      <div
        className="grid min-w-0 grow basis-3/5 grid-cols-2 items-start"
        style={{ columnGap }}
      >
        <InvoiceSellerDetails />
        <div className="flex min-w-0 flex-col gap-4">
          <InvoiceClientDetails />
          <InvoiceShipping />
        </div>
      </div>
      <InvoiceAmountBlock />
    </div>
  );
}

function RightColumnTotals() {
  return (
    <>
      <InvoicePricing />
      <InvoiceExchangeRate />
      <InvoiceTotalsSlot />
    </>
  );
}

// The totals in a rounded box in a wash of the accent colour.
function TintedBoxTotals() {
  const { accent } = useTheme();
  const isPreview = useIsPreview();

  return (
    <>
      <div
        className={cn(
          "mt-4 ml-auto w-fit max-w-full rounded-lg px-4 py-3",
          // While editing, the box reaches left far enough to hold the
          // controls that hang off a row's label.
          !isPreview && "pl-32"
        )}
        style={{ backgroundColor: getTintColour(accent) }}
      >
        <InvoicePricing />
        <InvoiceExchangeRate />
      </div>
      <InvoiceTotalsSlot />
    </>
  );
}

// The totals as the foot of the items' card: joined to the table in Preview,
// a box of its own under the Add item row while editing.
function CardFootTotals() {
  const { backgroundColor, borderColor } = useTableColours();
  const isPreview = useIsPreview();

  return (
    <>
      <div
        className={cn(
          "border px-4 py-3",
          isPreview ? "rounded-b-xl border-t-0" : "rounded-xl"
        )}
        style={{ backgroundColor, borderColor }}
      >
        <InvoicePricing />
        <InvoiceExchangeRate />
      </div>
      <InvoiceTotalsSlot />
    </>
  );
}

function StackedFoot() {
  return (
    <>
      <InvoicePaymentDetails />
      <InvoiceFooterSections />
    </>
  );
}

// Payment details on the left, the notes and what follows them on the right.
// A payment QR code sits beside the bank rows, which half the page can't
// hold in full (an IBAN is cut short), so with one the foot is stacked
// (issue #290). Typing a bank row is what makes a code printable, so both
// arrangements are the same elements and only the classes change: the field
// being typed in is never taken off the page.
function TwoColumnFoot() {
  const hasQrCode = useInvoiceStore(
    state => getPrintedSections(state).paymentQrCode
  );

  return (
    <div
      className={cn(!hasQrCode && "grid grid-cols-2 items-start")}
      style={{ columnGap: DETAILS_COLUMN_GAP * PX_PER_PT }}
    >
      <div className="min-w-0">
        <InvoicePaymentDetails />
      </div>
      <div className="min-w-0">
        <InvoiceFooterSections />
      </div>
    </div>
  );
}

const HEADERS: Record<InvoicePartVariants["header"], () => ReactNode> = {
  "title-left": TitleLeftHeader,
  "title-details": TitleDetailsHeader,
  "logo-left": LogoLeftHeader,
  band: BandHeader,
  "title-strip": TitleStripHeader,
  "title-only": TitleOnlyHeader
};

const PARTIES: Record<InvoicePartVariants["parties"], () => ReactNode> = {
  "two-column": TwoColumnParties,
  "side-by-side": SideBySideParties,
  "three-column": ThreeColumnParties,
  "with-amount": PartiesWithAmount
};

const ITEMS: Record<InvoicePartVariants["items"], () => ReactNode> = {
  boxed: InvoiceLineItems,
  ruled: InvoiceLineItems,
  card: InvoiceLineItems
};

const TOTALS: Record<InvoicePartVariants["totals"], () => ReactNode> = {
  "right-column": RightColumnTotals,
  "tinted-box": TintedBoxTotals,
  "card-foot": CardFootTotals
};

const FEET: Record<InvoicePartVariants["foot"], () => ReactNode> = {
  stacked: StackedFoot,
  "two-column": TwoColumnFoot
};
