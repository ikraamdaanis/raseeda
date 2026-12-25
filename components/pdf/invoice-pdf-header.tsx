import { Image as PDFImage, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import {
  PdfColumn,
  PdfMultilineText,
  PdfText
} from "~/components/pdf/invoice-pdf-text";
import type { Invoice } from "~/types";
import { getRoleSettings } from "~/utils/get-role-settings";
import { getPrintedLanguage, getPrintedWord } from "~/utils/label-preset";
import { measurePdfText } from "~/utils/measure-pdf-text";
import { withFallbackFonts } from "~/utils/pdf-fallback-fonts";
import { breakToFit } from "~/utils/pdf-line-breaks";
import {
  PDF_PAGE_PADDING,
  PDF_PAGE_SIZES,
  PDF_ROW_LINE_HEIGHT,
  pdfRoleStyle
} from "~/utils/pdf-styles";
import { getPrintedSections } from "~/utils/section-visibility";

const LOGO_SIZE = 96;
const LOGO_MARGIN = 24;
const TITLE_ROW_GAP = 12;
const STAMP_BORDER_WIDTH = 1.5;
const STAMP_PADDING_X = 7.5;
// The stamp's border and padding, either side of its word.
const STAMP_FRAME_WIDTH = (STAMP_BORDER_WIDTH + STAMP_PADDING_X) * 2;

const styles = StyleSheet.create({
  header: {
    // The editor's 8px gap plus the two fields' 1px borders, at the PDF's
    // 0.75 scale.
    marginBottom: 7.5,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start"
  },
  headerContent: {
    flex: 1,
    flexDirection: "column",
    gap: 16
  },
  logo: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
    objectFit: "cover",
    borderRadius: 4,
    backgroundColor: "#FFF3E8"
  },
  logoRight: {
    marginLeft: LOGO_MARGIN
  },
  logoLeft: {
    marginRight: LOGO_MARGIN
  },
  headerLogoLeft: {
    marginBottom: 7.5,
    flexDirection: "row",
    alignItems: "center"
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: TITLE_ROW_GAP
  },
  // The editor's stamp at the PDF's 0.75 scale.
  paidStamp: {
    borderWidth: STAMP_BORDER_WIDTH,
    borderRadius: 4.5,
    paddingHorizontal: STAMP_PADDING_X,
    paddingVertical: 1.5,
    transform: "rotate(-6deg)"
  },
  partyLabel: {
    fontWeight: "medium",
    fontSize: 12,
    lineHeight: PDF_ROW_LINE_HEIGHT
  }
});

// The title, with the PAID stamp beside it when that prints.
export function InvoicePdfTitle({
  invoice,
  isBesideLogo = true
}: {
  invoice: Invoice;
  // Whether the logo shares the title's line, taking from its room. The
  // band's logo sits above it.
  isBesideLogo?: boolean;
}) {
  const theme = invoice.theme;
  const printed = getPrintedSections(invoice);
  const titleStyle = pdfRoleStyle(theme, "title");
  const stampStyle = pdfRoleStyle(theme, "title", {
    fontSize: 13.5,
    letterSpacing: 2.7,
    color: theme.accent
  });
  const paidWord = getPrintedWord("paid", getPrintedLanguage(invoice));
  // The stamp keeps its word's width whatever room the title leaves. It's a
  // minimum width because react-pdf reads a flexShrink of 0 as 1.
  const stampWidth =
    Math.ceil(measurePdfText(paidWord, stampStyle)) + STAMP_FRAME_WIDTH;
  // The room a title has beside the logo and the stamp. The title is set
  // large, so one long word can be wider than that and print under them: a
  // word that wide may break anywhere, as the editor's page breaks it.
  const titleColumnWidth =
    PDF_PAGE_SIZES[invoice.paperSize].width -
    PDF_PAGE_PADDING * 2 -
    (isBesideLogo && printed.logo && invoice.image
      ? LOGO_SIZE + LOGO_MARGIN
      : 0) -
    (printed.paidStamp ? TITLE_ROW_GAP + stampWidth : 0);

  function measureTitle(text: string) {
    return measurePdfText(
      titleStyle.textTransform === "uppercase" ? text.toUpperCase() : text,
      titleStyle
    );
  }

  // A title set against the right margin takes the row's whole width to move
  // across. One on the left starts as wide as its text, so the stamp stays
  // beside it, and gives way when the row is narrower: a longer title wraps
  // clear of the stamp (issue #299). The width is given as its flex basis
  // because react-pdf doesn't set a text again once flexbox has shrunk it,
  // and for the same reason it's never more than the room the title has.
  const titleFit =
    getRoleSettings(theme, "title").align === "left"
      ? {
          flexGrow: 0,
          flexShrink: 1,
          flexBasis: Math.min(
            Math.ceil(measureTitle(invoice.title)) + 1,
            titleColumnWidth
          )
        }
      : { flex: 1 };

  return (
    <View style={styles.titleRow}>
      <Text
        style={withFallbackFonts({ ...titleStyle, ...titleFit }, invoice.title)}
        hyphenationCallback={breakToFit(titleStyle, titleColumnWidth)}
      >
        {invoice.title}
      </Text>
      {printed.paidStamp && (
        <View
          style={{
            ...styles.paidStamp,
            borderColor: theme.accent,
            minWidth: stampWidth
          }}
        >
          <Text style={stampStyle}>{paidWord}</Text>
        </View>
      )}
    </View>
  );
}

// A party (the seller, the client, where it ships to): its label over its
// lines.
export function InvoicePdfParty({
  theme,
  party
}: {
  theme: Invoice["theme"];
  party: { label: string; content: string };
}) {
  return (
    <View>
      {party.label && (
        <PdfText
          style={{
            ...styles.partyLabel,
            ...pdfRoleStyle(theme, "sectionLabel")
          }}
        >
          {party.label}
        </PdfText>
      )}
      <PdfMultilineText
        text={party.content}
        style={pdfRoleStyle(theme, "sectionContent", {
          lineHeight: PDF_ROW_LINE_HEIGHT
        })}
      />
    </View>
  );
}

// The logo, when it prints, on the side of the header it's given, or with no
// margin of its own.
export function InvoicePdfLogo({
  invoice,
  side
}: {
  invoice: Invoice;
  side?: "left" | "right";
}) {
  if (!getPrintedSections(invoice).logo || !invoice.image) return null;

  return (
    <PDFImage
      src={invoice.image}
      style={[
        styles.logo,
        side === "left" && styles.logoLeft,
        side === "right" && styles.logoRight
      ].filter(style => !!style)}
    />
  );
}

// A header's two sides: what it says and the logo, which sits on the right
// unless the layout puts it on the left.
export function InvoicePdfHeader({
  invoice,
  logoSide = "right",
  children
}: {
  invoice: Invoice;
  logoSide?: "left" | "right";
  children: ReactNode;
}) {
  const logoWidth =
    getPrintedSections(invoice).logo && invoice.image
      ? LOGO_SIZE + LOGO_MARGIN
      : 0;
  const content = (
    <View style={styles.headerContent}>
      <PdfColumn width={rowWidth => rowWidth - logoWidth}>{children}</PdfColumn>
    </View>
  );

  if (logoSide === "left") {
    return (
      <View style={styles.headerLogoLeft}>
        <InvoicePdfLogo invoice={invoice} side="left" />
        {content}
      </View>
    );
  }

  return (
    <View style={styles.header}>
      {content}
      <InvoicePdfLogo invoice={invoice} side="right" />
    </View>
  );
}
