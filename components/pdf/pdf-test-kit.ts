import { Font, renderToBuffer } from "@react-pdf/renderer";
import { join } from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { InvoicePDF } from "~/components/pdf/invoice-generator";
import type { Invoice } from "~/types";
import { calculateInvoiceTotals } from "~/utils/calculate-invoice-totals";
import { loadInvoicePdfFonts } from "~/utils/measure-pdf-text";
import { getPrintedText } from "~/utils/printed-text";
import { PDF_FONT_FAMILIES } from "~/utils/register-invoice-pdf-fonts";

// For tests that lay out a real PDF with react-pdf and read back what it
// printed and where.

// The fonts' addresses are the dev server's (/styles/pdf-fonts/...), read
// from disk here.
export function registerPdfFontsFromDisk() {
  for (const font of PDF_FONT_FAMILIES) {
    Font.register({
      family: font.family,
      fonts: font.fonts.map(weight => ({
        ...weight,
        src: join(process.cwd(), weight.src)
      }))
    });
  }
}

// The invoice's PDF, with its totals worked out as the store would.
export async function renderInvoicePdf(invoice: Invoice) {
  await loadInvoicePdfFonts(invoice.theme, getPrintedText(invoice));

  // A plain function component, so calling it gives the Document element.
  const pdf = await renderToBuffer(
    InvoicePDF({ invoice: { ...invoice, ...calculateInvoiceTotals(invoice) } })
  );

  return new Uint8Array(pdf);
}

// Every run of text the PDF prints, with its box in points from the page's
// left and top edges. A line of text is one run.
export async function readPdfText(bytes: Uint8Array) {
  const pdf = await getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
  const runs: {
    text: string;
    page: number;
    left: number;
    right: number;
    top: number;
    bottom: number;
  }[] = [];

  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number);
    const { height } = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();

    for (const item of content.items) {
      if (!("str" in item) || item.str.trim() === "") continue;

      runs.push({
        text: item.str,
        page: number,
        left: item.transform[4],
        right: item.transform[4] + item.width,
        top: height - item.transform[5] - item.height,
        bottom: height - item.transform[5]
      });
    }
  }

  return { pages: pdf.numPages, runs };
}
