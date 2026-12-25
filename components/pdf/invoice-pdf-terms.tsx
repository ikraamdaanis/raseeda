import { StyleSheet } from "@react-pdf/renderer";
import { PdfText } from "~/components/pdf/invoice-pdf-text";
import type { Invoice } from "~/types";
import { PDF_HEADING_PRESENCE_AHEAD, pdfRoleStyle } from "~/utils/pdf-styles";

const styles = StyleSheet.create({
  termsTitle: {
    marginTop: 20,
    marginBottom: 4,
    fontWeight: "medium",
    fontSize: 12
  },
  termsContent: {
    fontSize: 10
  },
  untitledContent: {
    marginTop: 20
  }
});

// Straight on the page, like InvoicePdfTextSection, so the heading keeps to
// its text across a page break.

export function InvoicePdfTerms({ invoice }: { invoice: Invoice }) {
  const theme = invoice.theme;

  if (!invoice.terms.content.trim()) {
    return null;
  }

  return (
    <>
      {invoice.terms.label && (
        <PdfText
          minPresenceAhead={PDF_HEADING_PRESENCE_AHEAD}
          style={{
            ...styles.termsTitle,
            ...pdfRoleStyle(theme, "sectionLabel")
          }}
        >
          {invoice.terms.label}
        </PdfText>
      )}
      <PdfText
        style={{
          ...styles.termsContent,
          ...(invoice.terms.label ? {} : styles.untitledContent),
          ...pdfRoleStyle(theme, "termsContent")
        }}
      >
        {invoice.terms.content}
      </PdfText>
    </>
  );
}
