import { Document, Page, StyleSheet } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import { InvoicePdfDetails } from "~/components/pdf/invoice-pdf-details";
import { InvoicePdfHeader } from "~/components/pdf/invoice-pdf-header";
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
import { buildInvoiceViewModel } from "~/utils/build-invoice-view-model";
import { PDF_PAGE_PADDING, PDF_PAGE_SIZES } from "~/utils/pdf-styles";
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
  const imageUrl = getPrintedSections(invoice).logo ? invoice.image : "";

  return <InvoicePdfHeader invoice={invoice} imageUrl={imageUrl} />;
}

function TwoColumnParties({ invoice, model }: PartProps) {
  return <InvoicePdfDetails invoice={invoice} detailRows={model.detailRows} />;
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

function RightColumnTotals({ invoice, model }: PartProps) {
  return (
    <InvoicePdfTotals
      invoice={invoice}
      summaryRows={model.summaryRows}
      conversion={model.conversion}
    />
  );
}

function StackedFoot({ invoice }: PartProps) {
  const printed = getPrintedSections(invoice);

  return (
    <>
      {printed.paymentDetails && <InvoicePdfPaymentDetails invoice={invoice} />}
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

const HEADERS: Record<
  InvoicePartVariants["header"],
  (props: PartProps) => ReactNode
> = { "title-left": TitleLeftHeader };

const PARTIES: Record<
  InvoicePartVariants["parties"],
  (props: PartProps) => ReactNode
> = { "two-column": TwoColumnParties };

const ITEMS: Record<
  InvoicePartVariants["items"],
  (props: PartProps) => ReactNode
> = { boxed: BoxedItems };

const TOTALS: Record<
  InvoicePartVariants["totals"],
  (props: PartProps) => ReactNode
> = { "right-column": RightColumnTotals };

const FEET: Record<
  InvoicePartVariants["foot"],
  (props: PartProps) => ReactNode
> = { stacked: StackedFoot };
