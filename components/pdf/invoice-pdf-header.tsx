import { Image as PDFImage, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import { PdfMultilineText } from "~/components/pdf/invoice-pdf-text";
import type { Invoice } from "~/types";
import { getRoleSettings } from "~/utils/get-role-settings";
import { getPrintedLanguage, getPrintedWord } from "~/utils/label-preset";
import { PDF_ROW_LINE_HEIGHT, pdfRoleStyle } from "~/utils/pdf-styles";
import { getPrintedSections } from "~/utils/section-visibility";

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
    width: 96,
    height: 96,
    objectFit: "cover",
    borderRadius: 4,
    backgroundColor: "#FFF3E8"
  },
  logoRight: {
    marginLeft: 24
  },
  logoLeft: {
    marginRight: 24
  },
  headerLogoLeft: {
    marginBottom: 7.5,
    flexDirection: "row",
    alignItems: "center"
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12
  },
  // The editor's stamp at the PDF's 0.75 scale.
  paidStamp: {
    borderWidth: 1.5,
    borderRadius: 4.5,
    paddingHorizontal: 7.5,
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
export function InvoicePdfTitle({ invoice }: { invoice: Invoice }) {
  const theme = invoice.theme;
  // A title set against the right margin needs the row's whole width to move
  // across; one on the left keeps its own, so the stamp stays beside it.
  const titleFill =
    getRoleSettings(theme, "title").align === "left" ? undefined : { flex: 1 };

  return (
    <View style={styles.titleRow}>
      <Text style={pdfRoleStyle(theme, "title", titleFill)}>
        {invoice.title}
      </Text>
      {getPrintedSections(invoice).paidStamp && (
        <View style={{ ...styles.paidStamp, borderColor: theme.accent }}>
          <Text
            style={pdfRoleStyle(theme, "title", {
              fontSize: 13.5,
              letterSpacing: 2.7,
              color: theme.accent
            })}
          >
            {getPrintedWord("paid", getPrintedLanguage(invoice))}
          </Text>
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
        <Text
          style={{
            ...styles.partyLabel,
            ...pdfRoleStyle(theme, "sectionLabel")
          }}
        >
          {party.label}
        </Text>
      )}
      <PdfMultilineText
        text={party.content}
        style={pdfRoleStyle(theme, "sectionContent", {
          lineHeight: PDF_ROW_LINE_HEIGHT
        })}
        wholeWords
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
  if (logoSide === "left") {
    return (
      <View style={styles.headerLogoLeft}>
        <InvoicePdfLogo invoice={invoice} side="left" />
        <View style={styles.headerContent}>{children}</View>
      </View>
    );
  }

  return (
    <View style={styles.header}>
      <View style={styles.headerContent}>{children}</View>
      <InvoicePdfLogo invoice={invoice} side="right" />
    </View>
  );
}
