import { Link, StyleSheet, View } from "@react-pdf/renderer";
import {
  getPaymentQrCodeWidth,
  InvoicePdfPaymentQrCode
} from "~/components/pdf/invoice-pdf-payment-qr-code";
import { PdfColumn, PdfText } from "~/components/pdf/invoice-pdf-text";
import { resolveCurrencyCode } from "~/consts/currencies";
import type { Invoice } from "~/types";
import { getPrintedLanguage, getPrintedWord } from "~/utils/label-preset";
import { getPaymentRows } from "~/utils/payment-details";
import { getPaymentQrCode } from "~/utils/payment-qr-code";
import { withFallbackFonts } from "~/utils/pdf-fallback-fonts";
import { PDF_HEADING_PRESENCE_AHEAD, pdfRoleStyle } from "~/utils/pdf-styles";
import { getPrintedSections } from "~/utils/section-visibility";

const BODY_GAP = 12;
const FIELD_GAP = 6;
const FIELD_LABEL_WIDTH = 96;

const styles = StyleSheet.create({
  // The gap above the section, under its heading's top or the rows' when
  // there's no heading.
  sectionStart: {
    marginTop: 20
  },
  body: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: BODY_GAP
  },
  fields: {
    flex: 1,
    flexDirection: "column",
    gap: 3
  },
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: FIELD_GAP
  },
  fieldLabel: {
    width: FIELD_LABEL_WIDTH,
    flexShrink: 0
  },
  fieldValue: {
    flex: 1
  },
  link: {
    textDecoration: "underline"
  },
  terms: {
    marginTop: 6
  }
});

export function InvoicePdfPaymentDetails({ invoice }: { invoice: Invoice }) {
  const { theme, paymentDetails } = invoice;
  const rows = getPaymentRows(paymentDetails, resolveCurrencyCode(invoice));

  if (rows.length === 0 && !paymentDetails.terms.trim()) {
    return null;
  }

  const qrCode = getPaymentQrCode(invoice);
  const qrPayload =
    getPrintedSections(invoice).paymentQrCode && "payload" in qrCode
      ? qrCode.payload
      : "";
  // Labels and values share the body text style, so they read as one block.
  const labelStyle = pdfRoleStyle(theme, "termsContent", styles.fieldLabel);
  const valueStyle = pdfRoleStyle(theme, "termsContent", styles.fieldValue);
  // A link inside a text is blue unless told its colour.
  const linkStyle = { ...styles.link, color: valueStyle.color };
  const qrCaption = getPrintedWord("scanToPay", getPrintedLanguage(invoice));
  // What the code beside the rows and a row's label take from its value.
  const besideValueWidth =
    (qrPayload === ""
      ? 0
      : BODY_GAP +
        getPaymentQrCodeWidth({
          theme,
          payload: qrPayload,
          caption: qrCaption
        })) +
    FIELD_LABEL_WIDTH +
    FIELD_GAP;

  return (
    <>
      {paymentDetails.label && (
        <PdfText
          minPresenceAhead={PDF_HEADING_PRESENCE_AHEAD}
          style={pdfRoleStyle(theme, "sectionLabel", styles.sectionStart)}
        >
          {paymentDetails.label}
        </PdfText>
      )}
      <View style={paymentDetails.label ? undefined : styles.sectionStart}>
        {rows.length > 0 && (
          <View style={styles.body}>
            <View style={styles.fields}>
              {rows.map(row => (
                <View key={row.id} style={styles.field}>
                  <PdfText style={labelStyle}>{row.label}</PdfText>
                  <PdfColumn width={rowWidth => rowWidth - besideValueWidth}>
                    <PdfText style={withFallbackFonts(valueStyle, row.value)}>
                      {row.href ? (
                        <Link
                          src={row.href}
                          style={withFallbackFonts(linkStyle, row.value)}
                        >
                          {row.value}
                        </Link>
                      ) : (
                        row.value
                      )}
                    </PdfText>
                  </PdfColumn>
                </View>
              ))}
            </View>
            {qrPayload !== "" && (
              <InvoicePdfPaymentQrCode
                theme={theme}
                payload={qrPayload}
                caption={qrCaption}
              />
            )}
          </View>
        )}
        {paymentDetails.terms.trim() !== "" && (
          <PdfText style={pdfRoleStyle(theme, "termsContent", styles.terms)}>
            {paymentDetails.terms}
          </PdfText>
        )}
      </View>
    </>
  );
}
