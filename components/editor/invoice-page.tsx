import type { ReactNode } from "react";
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

const HEADERS: Record<InvoicePartVariants["header"], () => ReactNode> = {
  "title-left": TitleLeftHeader
};

const PARTIES: Record<InvoicePartVariants["parties"], () => ReactNode> = {
  "two-column": TwoColumnParties
};

const ITEMS: Record<InvoicePartVariants["items"], () => ReactNode> = {
  boxed: InvoiceLineItems
};

const TOTALS: Record<InvoicePartVariants["totals"], () => ReactNode> = {
  "right-column": RightColumnTotals
};

const FEET: Record<InvoicePartVariants["foot"], () => ReactNode> = {
  stacked: StackedFoot
};
