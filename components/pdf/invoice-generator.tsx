import { Document, Page, StyleSheet, View } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import {
  InvoicePdfClient,
  InvoicePdfColumns,
  InvoicePdfDetailRows,
  InvoicePdfThreeColumns
} from "~/components/pdf/invoice-pdf-details";
import {
  InvoicePdfHeader,
  InvoicePdfLogo,
  InvoicePdfParty,
  InvoicePdfTitle
} from "~/components/pdf/invoice-pdf-header";
import { InvoicePdfItemsTable } from "~/components/pdf/invoice-pdf-items-table";
import { InvoicePdfPageNumber } from "~/components/pdf/invoice-pdf-page-number";
import { InvoicePdfPaymentDetails } from "~/components/pdf/invoice-pdf-payment-details";
import { InvoicePdfSignature } from "~/components/pdf/invoice-pdf-signature";
import { PdfColumn, PdfText } from "~/components/pdf/invoice-pdf-text";
import { InvoicePdfTextSection } from "~/components/pdf/invoice-pdf-text-section";
import { InvoicePdfTotals } from "~/components/pdf/invoice-pdf-totals";
import { DOCUMENT_TYPE_DEFAULTS } from "~/consts/document-types";
import { getInvoiceFontDefinition } from "~/consts/invoice-fonts";
import { LAYOUTS } from "~/consts/invoice-layouts";
import type { Invoice, InvoicePartVariants, InvoiceViewModel } from "~/types";
import { getAmountDue, getAmountDueLine } from "~/utils/amount-due";
import { buildInvoiceViewModel } from "~/utils/build-invoice-view-model";
import { DETAILS_COLUMN_GAP } from "~/utils/detail-label-width";
import { measurePdfText } from "~/utils/measure-pdf-text";
import { getTintColour } from "~/utils/muted-colour";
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
        <PdfColumn
          width={PDF_PAGE_SIZES[invoice.paperSize].width - PDF_PAGE_PADDING * 2}
        >
          <Header invoice={invoice} model={model} />
          <Parties invoice={invoice} model={model} />
          <Items invoice={invoice} model={model} />
          <Totals invoice={invoice} model={model} />
          <Foot invoice={invoice} model={model} />
        </PdfColumn>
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

// A wash of the accent colour from the page's top and side edges, holding the
// logo, then the title with what is owed beside it, or under it when the two
// don't fit on a line (issue #291).
function BandHeader({ invoice, model }: PartProps) {
  const theme = invoice.theme;

  return (
    <View
      style={[
        partStyles.band,
        { backgroundColor: getTintColour(theme.accent) }
      ]}
    >
      <InvoicePdfLogo invoice={invoice} />
      <View style={partStyles.bandRow}>
        <View style={partStyles.bandTitle}>
          <InvoicePdfTitle invoice={invoice} isBesideLogo={false} />
        </View>
        <AmountBlock invoice={invoice} model={model} />
      </View>
    </View>
  );
}

// The title with the logo on the right, then the details in a strip across
// the page.
function TitleStripHeader({ invoice, model }: PartProps) {
  return (
    <>
      <InvoicePdfHeader invoice={invoice}>
        <InvoicePdfTitle invoice={invoice} />
      </InvoicePdfHeader>
      <View style={partStyles.strip}>
        <InvoicePdfDetailRows
          invoice={invoice}
          detailRows={model.detailRows}
          arrangement="strip"
        />
      </View>
    </>
  );
}

// The title with the logo on the right.
function TitleOnlyHeader({ invoice }: PartProps) {
  return (
    <InvoicePdfHeader invoice={invoice}>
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
  const amountLine = getAmountDueLine(model, invoice.documentType);

  return (
    <View style={partStyles.sideBySide}>
      <InvoicePdfColumns
        left={<InvoicePdfParty theme={invoice.theme} party={invoice.seller} />}
        right={<InvoicePdfClient invoice={invoice} />}
      />
      {!!amountLine && (
        <PdfText
          style={pdfRoleStyle(invoice.theme, "amountDue", {
            marginBottom: 20
          })}
        >
          {amountLine}
        </PdfText>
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
        arrangement="stacked"
      />
    </InvoicePdfThreeColumns>
  );
}

// The seller and the client side by side, what is owed against the right
// margin. The two parties keep at least three fifths of the row between
// them, each column wide enough for an everyday email address on one line: a
// figure too long to sit in what they leave drops under them (issue #289).
function PartiesWithAmount({ invoice, model }: PartProps) {
  const blockWidth = getAmountBlockWidth(invoice, model);

  // The room the block leaves the two parties: all of the row when there is
  // no block or it has dropped under them. A point spare either way, so a
  // block measured a hair narrower than it sets never leaves a party
  // thinking it has more room than it does.
  function getPartyWidth(rowWidth: number) {
    const isBlockBeside =
      blockWidth > 0 &&
      blockWidth + DETAILS_COLUMN_GAP <=
        rowWidth * (1 - WITH_AMOUNT_PARTIES_SHARE) + 1;
    const partiesWidth = isBlockBeside
      ? rowWidth - DETAILS_COLUMN_GAP - blockWidth - 1
      : rowWidth;

    return (partiesWidth - DETAILS_COLUMN_GAP) / 2;
  }

  return (
    <View style={partStyles.withAmount}>
      <View style={partStyles.withAmountParties}>
        <PdfColumn width={getPartyWidth}>
          <View style={partStyles.footColumn}>
            <InvoicePdfParty theme={invoice.theme} party={invoice.seller} />
          </View>
          <View style={partStyles.footColumn}>
            <InvoicePdfClient invoice={invoice} />
          </View>
        </PdfColumn>
      </View>
      <AmountBlock invoice={invoice} model={model} />
    </View>
  );
}

// The amount block's lines, each with its style.
function getAmountBlockLines({ invoice, model }: PartProps) {
  const theme = invoice.theme;
  const amountDue = getAmountDue(model, invoice.documentType);

  if (!amountDue) return [];

  return [
    { text: amountDue.label, style: pdfRoleStyle(theme, "amountDueLabel") },
    {
      text: amountDue.value,
      style: pdfRoleStyle(theme, "amountDue", { lineHeight: 1.25 })
    },
    { text: amountDue.due, style: pdfRoleStyle(theme, "amountDueLabel") }
  ].filter(line => !!line.text);
}

// How wide the amount block sets: as wide as its widest line, and no wider
// than the row.
function getAmountBlockWidth(invoice: Invoice, model: InvoiceViewModel) {
  return Math.max(
    0,
    ...getAmountBlockLines({ invoice, model }).map(line =>
      measurePdfText(line.text, line.style)
    )
  );
}

// What is owed as a block: the total's label, the figure, then the due date.
function AmountBlock(props: PartProps) {
  const lines = getAmountBlockLines(props);

  if (lines.length === 0) return null;

  return (
    <View style={partStyles.bandAmount}>
      {lines.map((line, index) => (
        <PdfText key={index} style={line.style}>
          {line.text}
        </PdfText>
      ))}
    </View>
  );
}

function CardItems({ invoice, model }: PartProps) {
  return (
    <InvoicePdfItemsTable
      invoice={invoice}
      lineItems={model.lineItems}
      conversion={model.conversion}
      hasTaxColumn={model.hasTaxColumn}
      frame="card"
    />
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

// The totals in a rounded box in a wash of the accent colour.
function TintedBoxTotals({ invoice, model }: PartProps) {
  return (
    <InvoicePdfTotals
      invoice={invoice}
      summaryRows={model.summaryRows}
      conversion={model.conversion}
      boxColour={getTintColour(invoice.theme.accent)}
    />
  );
}

// The totals as the foot of the items' card.
function CardFootTotals({ invoice, model }: PartProps) {
  return (
    <InvoicePdfTotals
      invoice={invoice}
      summaryRows={model.summaryRows}
      conversion={model.conversion}
      isCardFoot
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
      {printed.terms && (
        <InvoicePdfTextSection
          theme={invoice.theme}
          label={invoice.terms.label}
          content={invoice.terms.content}
        />
      )}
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
// A payment QR code sits beside the bank rows, which half the page can't
// hold in full (an IBAN is cut short), so with one the foot is stacked
// (issue #290).
function TwoColumnFoot(props: PartProps) {
  if (getPrintedSections(props.invoice).paymentQrCode) {
    return <StackedFoot {...props} />;
  }

  return (
    <View style={partStyles.twoColumnFoot}>
      <PdfColumn width={halveRow}>
        <View style={partStyles.footColumn}>
          <PaymentDetails {...props} />
        </View>
        <View style={partStyles.footColumn}>
          <ClosingSections {...props} />
        </View>
      </PdfColumn>
    </View>
  );
}

// Each of two columns' share of a row, with the gap between them.
function halveRow(rowWidth: number) {
  return (rowWidth - DETAILS_COLUMN_GAP) / 2;
}

// The share of their row the two parties keep beside the amount block.
const WITH_AMOUNT_PARTIES_SHARE = 0.6;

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
  },
  band: {
    marginTop: -PDF_PAGE_PADDING,
    marginHorizontal: -PDF_PAGE_PADDING,
    paddingTop: PDF_PAGE_PADDING,
    paddingHorizontal: PDF_PAGE_PADDING,
    paddingBottom: 24,
    gap: 24
  },
  bandRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-end",
    justifyContent: "flex-end",
    columnGap: 18,
    rowGap: 12
  },
  bandTitle: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: "auto",
    maxWidth: "100%"
  },
  bandAmount: {
    maxWidth: "100%",
    alignItems: "flex-end"
  },
  strip: {
    marginTop: 7.5,
    marginBottom: 4
  },
  withAmount: {
    marginTop: 18,
    marginBottom: 20,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    alignItems: "flex-start",
    columnGap: DETAILS_COLUMN_GAP,
    rowGap: 12
  },
  withAmountParties: {
    flexGrow: 1,
    flexBasis: `${WITH_AMOUNT_PARTIES_SHARE * 100}%`,
    flexDirection: "row",
    gap: DETAILS_COLUMN_GAP
  }
});

const HEADERS: Record<
  InvoicePartVariants["header"],
  (props: PartProps) => ReactNode
> = {
  "title-left": TitleLeftHeader,
  "title-details": TitleDetailsHeader,
  "logo-left": LogoLeftHeader,
  band: BandHeader,
  "title-strip": TitleStripHeader,
  "title-only": TitleOnlyHeader
};

const PARTIES: Record<
  InvoicePartVariants["parties"],
  (props: PartProps) => ReactNode
> = {
  "two-column": TwoColumnParties,
  "side-by-side": SideBySideParties,
  "three-column": ThreeColumnParties,
  "with-amount": PartiesWithAmount
};

const ITEMS: Record<
  InvoicePartVariants["items"],
  (props: PartProps) => ReactNode
> = { boxed: BoxedItems, ruled: RuledItems, card: CardItems };

const TOTALS: Record<
  InvoicePartVariants["totals"],
  (props: PartProps) => ReactNode
> = {
  "right-column": RightColumnTotals,
  "tinted-box": TintedBoxTotals,
  "card-foot": CardFootTotals
};

const FEET: Record<
  InvoicePartVariants["foot"],
  (props: PartProps) => ReactNode
> = { stacked: StackedFoot, "two-column": TwoColumnFoot };
