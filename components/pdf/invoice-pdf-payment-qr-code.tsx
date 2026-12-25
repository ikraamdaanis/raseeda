import { Path, Rect, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import {
  PAYMENT_QR_CODE_QUIET_ZONE,
  PAYMENT_QR_CODE_SIZE_MM
} from "~/consts/payment-qr-code";
import { POINTS_PER_MM } from "~/consts/signature";
import type { InvoiceTheme } from "~/types";
import { measurePdfText } from "~/utils/measure-pdf-text";
import { pdfRoleStyle } from "~/utils/pdf-styles";
import { getQrCodePath } from "~/utils/qr-code";

const styles = StyleSheet.create({
  block: {
    flexShrink: 0,
    alignItems: "center"
  },
  caption: {
    marginTop: 2,
    textAlign: "center"
  }
});

// How wide the code and its quiet zone print, in points.
function getCodeWidth(size: number) {
  return (
    ((PAYMENT_QR_CODE_SIZE_MM * POINTS_PER_MM) / size) *
    (size + PAYMENT_QR_CODE_QUIET_ZONE * 2)
  );
}

// The room the block takes beside the bank rows: the code's, or its
// caption's where that is wider.
export function getPaymentQrCodeWidth({
  theme,
  payload,
  caption
}: {
  theme: InvoiceTheme;
  payload: string;
  caption: string;
}) {
  return Math.max(
    getCodeWidth(getQrCodePath(payload).size),
    Math.ceil(measurePdfText(caption, pdfRoleStyle(theme, "termsContent")))
  );
}

// A payment QR code, drawn on the device, with "Scan to pay" (the caption, in
// the invoice's language) under it. The
// code is 2.5cm across, its quiet zone white around it, and it never splits
// across pages.
export function InvoicePdfPaymentQrCode({
  theme,
  payload,
  caption
}: {
  theme: InvoiceTheme;
  payload: string;
  caption: string;
}) {
  const { size, path } = getQrCodePath(payload);
  const quietZone = PAYMENT_QR_CODE_QUIET_ZONE;
  const fullSize = size + quietZone * 2;
  const width = getCodeWidth(size);

  return (
    <View style={styles.block} wrap={false}>
      <Svg
        width={width}
        height={width}
        viewBox={`${-quietZone} ${-quietZone} ${fullSize} ${fullSize}`}
      >
        <Rect
          x={-quietZone}
          y={-quietZone}
          width={fullSize}
          height={fullSize}
          fill="#ffffff"
        />
        <Path d={path} fill="#000000" />
      </Svg>
      <Text style={pdfRoleStyle(theme, "termsContent", styles.caption)}>
        {caption}
      </Text>
    </View>
  );
}
