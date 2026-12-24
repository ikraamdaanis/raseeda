import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import {
  InvoicePdfClient,
  InvoicePdfColumns,
  InvoicePdfDetailRows,
  InvoicePdfThreeColumns
} from "~/components/pdf/invoice-pdf-details";
import {
  InvoicePdfHeader,
  InvoicePdfParty,
  InvoicePdfTitle
} from "~/components/pdf/invoice-pdf-header";
import { InvoicePdfItemsTable } from "~/components/pdf/invoice-pdf-items-table";
import { InvoicePdfPageNumber } from "~/components/pdf/invoice-pdf-page-number";
import { InvoicePdfPaymentDetails } from "~/components/pdf/invoice-pdf-payment-details";
import { InvoicePdfSignature } from "~/components/pdf/invoice-pdf-signature";
import { InvoicePdfTerms } from "~/components/pdf/invoice-pdf-terms";
import { InvoicePdfTextSection } from "~/components/pdf/invoice-pdf-text-section";
import { InvoicePdfTotals } from "~/components/pdf/invoice-pdf-totals";
import { DOCUMENT_TYPE_DEFAULTS } from "~/consts/document-types";
import { getInvoiceFontDefinition } from "~/consts/invoice-fonts";
import { LAYOUTS } from "~/consts/invoice-layouts";
import type { Invoice, InvoicePartVariants, InvoiceViewModel } from "~/types";
import { getAmountDueLine } from "~/utils/amount-due";
import { buildInvoiceViewModel } from "~/utils/build-invoice-view-model";
import { DETAILS_COLUMN_GAP } from "~/utils/detail-label-width";
import {
  PDF_PAGE_PADDING,
  PDF_PAGE_SIZES,
  pdfRoleStyle
} from "~/utils/pdf-styles";
import { registerInvoicePdfFonts } from "~/utils/register-invoice-pdf-fonts";
import { getPrintedSections } from "~/utils/section-visibility";

registerInvoicePdfFonts();

// The PDF, arranged as the invoice's layout says (issue #272): each part is
// drawn in the variant the layout picks. The editor's twin is
// components/editor/invoice-page.tsx; a variant added here is added there.
export function InvoicePDF({ invoice }: { invoice: Invoice }) {
  // invoice.image and invoice.signature.image should already be blob URLs or
  // empty strings
  // Sets the PDF's /Title metadata, which the browser's viewer uses as the
  // default filename when the user saves. Without it, saving from the preview
  // tab defaults to the blob URL's UUID (e.g. b3d1c2a8-….pdf).
  const typeName = DOCUMENT_TYPE_DEFAULTS[invoice.documentType].title;
  const documentTitle = invoice.number
    ? `${typeName} ${invoice.number}`
    : invoice.title || typeName;
  const baseFont = getInvoiceFontDefinition(invoice.theme.font);
  const parts = LAYOUTS[invoice.theme.layout].parts;
  const model = buildInvoiceViewModel(invoice);
  const Header = HEADERS[parts.header];
  const Parties = PARTIES[parts.parties];
  const Items = ITEMS[parts.items];
  const Totals = TOTALS[parts.totals];
  const Foot = FEET[parts.foot];
  const styles = StyleSheet.create({
    page: {
      fontFamily: baseFont.pdfFamily,
      fontSize: 12,
      padding: PDF_PAGE_PADDING,
      backgroundColor: invoice.pdfSettings.backgroundColor
    }
  });

  return (
    <Document title={documentTitle}>
      <Page size={PDF_PAGE_SIZES[invoice.paperSize]} style={styles.page}>
        <InvoicePdfPageNumber theme={invoice.theme} />
        <Header invoice={invoice} model={model} />
        <Parties invoice={invoice} model={model} />
        <Items invoice={invoice} model={model} />
        <Totals invoice={invoice} model={model} />
        <Foot invoice={invoice} model={model} />
      </Page>
    </Document>
  );
}

// What every part's variant is given: the invoice and what it prints.
type PartProps = { invoice: Invoice; model: InvoiceViewModel };

function TitleLeftHeader({ invoice }: PartProps) {
  return (
    <InvoicePdfHeader invoice={invoice}>
      <InvoicePdfTitle invoice={invoice} />
      <InvoicePdfParty theme={invoice.theme} party={invoice.seller} />
    </InvoicePdfHeader>
  );
}

// The title over the number and dates, the logo on the right.
function TitleDetailsHeader({ invoice, model }: PartProps) {
  return (
    <InvoicePdfHeader invoice={invoice}>
      <InvoicePdfTitle invoice={invoice} />
      <InvoicePdfDetailRows invoice={invoice} detailRows={model.detailRows} />
    </InvoicePdfHeader>
  );
}

// The logo on the left, the title against the right margin.
function LogoLeftHeader({ invoice }: PartProps) {
  return (
    <InvoicePdfHeader invoice={invoice} logoSide="left">
      <InvoicePdfTitle invoice={invoice} />
    </InvoicePdfHeader>
  );
}

function TwoColumnParties({ invoice, model }: PartProps) {
  return (
    <InvoicePdfColumns
      left={<InvoicePdfClient invoice={invoice} />}
      right={
        <InvoicePdfDetailRows invoice={invoice} detailRows={model.detailRows} />
      }
    />
  );
}

// The seller on the left and the client on the right, each under its label,
// then the line saying what is owed.
function SideBySideParties({ invoice, model }: PartProps) {
  const amountLine = getAmountDueLine(model);

  return (
    <View style={partStyles.sideBySide}>
      <InvoicePdfColumns
        left={<InvoicePdfParty theme={invoice.theme} party={invoice.seller} />}
        right={<InvoicePdfClient invoice={invoice} />}
      />
      {!!amountLine && (
        <Text
          style={pdfRoleStyle(invoice.theme, "amountDue", {
            marginBottom: 20
          })}
        >
          {amountLine}
        </Text>
      )}
    </View>
  );
}

function BoxedItems({ invoice, model }: PartProps) {
  return (
    <InvoicePdfItemsTable
      invoice={invoice}
      lineItems={model.lineItems}
      conversion={model.conversion}
      hasTaxColumn={model.hasTaxColumn}
    />
  );
}

// The seller, the client and the details, a column each, every detail's
// label over its value.
function ThreeColumnParties({ invoice, model }: PartProps) {
  return (
    <InvoicePdfThreeColumns>
      <InvoicePdfParty theme={invoice.theme} party={invoice.seller} />
      <InvoicePdfClient invoice={invoice} />
      <InvoicePdfDetailRows
        invoice={invoice}
        detailRows={model.detailRows}
        stacked
      />
    </InvoicePdfThreeColumns>
  );
}

function RuledItems({ invoice, model }: PartProps) {
  return (
    <InvoicePdfItemsTable
      invoice={invoice}
      lineItems={model.lineItems}
      conversion={model.conversion}
      hasTaxColumn={model.hasTaxColumn}
      frame="ruled"
    />
  );
}

function RightColumnTotals({ invoice, model }: PartProps) {
  return (
    <InvoicePdfTotals
      invoice={invoice}
      summaryRows={model.summaryRows}
      conversion={model.conversion}
    />
  );
}

function PaymentDetails({ invoice }: PartProps) {
  if (!getPrintedSections(invoice).paymentDetails) return null;

  return <InvoicePdfPaymentDetails invoice={invoice} />;
}

// The notes, terms, late payment fee and signature, in that order.
function ClosingSections({ invoice }: PartProps) {
  const printed = getPrintedSections(invoice);

  return (
    <>
      {printed.notes && (
        <InvoicePdfTextSection
          theme={invoice.theme}
          label={invoice.notes.label}
          content={invoice.notes.content}
        />
      )}
      {printed.terms && <InvoicePdfTerms invoice={invoice} />}
      {printed.latePayment && (
        <InvoicePdfTextSection
          theme={invoice.theme}
          label={invoice.latePayment.label}
          content={invoice.latePayment.content}
        />
      )}
      {printed.signature && (
        <InvoicePdfSignature
          theme={invoice.theme}
          imageUrl={invoice.signature.image}
          caption={invoice.signature.caption}
        />
      )}
    </>
  );
}

function StackedFoot(props: PartProps) {
  return (
    <>
      <PaymentDetails {...props} />
      <ClosingSections {...props} />
    </>
  );
}

// Payment details on the left, the notes and what follows them on the right.
function TwoColumnFoot(props: PartProps) {
  return (
    <View style={partStyles.twoColumnFoot}>
      <View style={partStyles.footColumn}>
        <PaymentDetails {...props} />
      </View>
      <View style={partStyles.footColumn}>
        <ClosingSections {...props} />
      </View>
    </View>
  );
}

// The editor's spacing at the PDF's 0.75 scale.
const partStyles = StyleSheet.create({
  sideBySide: {
    marginTop: 10.5
  },
  twoColumnFoot: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: DETAILS_COLUMN_GAP
  },
  footColumn: {
    flex: 1
  }
});

const HEADERS: Record<
  InvoicePartVariants["header"],
  (props: PartProps) => ReactNode
> = {
  "title-left": TitleLeftHeader,
  "title-details": TitleDetailsHeader,
  "logo-left": LogoLeftHeader
};

const PARTIES: Record<
  InvoicePartVariants["parties"],
  (props: PartProps) => ReactNode
> = {
  "two-column": TwoColumnParties,
  "side-by-side": SideBySideParties,
  "three-column": ThreeColumnParties
};

const ITEMS: Record<
  InvoicePartVariants["items"],
  (props: PartProps) => ReactNode
> = { boxed: BoxedItems, ruled: RuledItems };

const TOTALS: Record<
  InvoicePartVariants["totals"],
  (props: PartProps) => ReactNode
> = { "right-column": RightColumnTotals };

const FEET: Record<
  InvoicePartVariants["foot"],
  (props: PartProps) => ReactNode
> = { stacked: StackedFoot, "two-column": TwoColumnFoot };
