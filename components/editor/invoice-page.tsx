import type { ReactNode } from "react";
import { InvoiceAmountLine } from "~/components/editor/invoice-amount-line";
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
import { useLayoutParts } from "~/stores/invoice-selectors";
import type { InvoicePartVariants } from "~/types";
import { DETAILS_COLUMN_GAP } from "~/utils/detail-label-width";
import { PX_PER_PT } from "~/utils/pdf-styles";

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

function TwoColumnParties() {
  return (
    <div
      className="mt-2 flex justify-between"
      style={{ gap: DETAILS_COLUMN_GAP * PX_PER_PT }}
    >
      <div className="flex flex-1 flex-col gap-4">
        <InvoiceClientDetails />
        <InvoiceShipping />
      </div>
      <div className="flex flex-1 flex-col items-start">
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
        <div className="flex flex-1 flex-col">
          <InvoiceSellerDetails />
        </div>
        <div className="flex flex-1 flex-col gap-4">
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
      <InvoiceDetails stacked />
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

function StackedFoot() {
  return (
    <>
      <InvoicePaymentDetails />
      <InvoiceFooterSections />
    </>
  );
}

// Payment details on the left, the notes and what follows them on the right.
function TwoColumnFoot() {
  return (
    <div
      className="grid grid-cols-2 items-start"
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
  "logo-left": LogoLeftHeader
};

const PARTIES: Record<InvoicePartVariants["parties"], () => ReactNode> = {
  "two-column": TwoColumnParties,
  "side-by-side": SideBySideParties,
  "three-column": ThreeColumnParties
};

const ITEMS: Record<InvoicePartVariants["items"], () => ReactNode> = {
  boxed: InvoiceLineItems,
  ruled: InvoiceLineItems
};

const TOTALS: Record<InvoicePartVariants["totals"], () => ReactNode> = {
  "right-column": RightColumnTotals
};

const FEET: Record<InvoicePartVariants["foot"], () => ReactNode> = {
  stacked: StackedFoot,
  "two-column": TwoColumnFoot
};
