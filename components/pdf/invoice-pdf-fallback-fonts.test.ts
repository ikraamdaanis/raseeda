import { beforeAll, describe, expect, it } from "vitest";
import {
  readPdfText,
  registerPdfFontsFromDisk,
  renderInvoicePdf
} from "~/components/pdf/pdf-test-kit";
import { invoiceDefault } from "~/stores/invoice-store";
import type { Invoice, InvoiceFont } from "~/types";
import { loadInvoicePdfFonts, measurePdfText } from "~/utils/measure-pdf-text";
import { pdfRoleStyle } from "~/utils/pdf-styles";

beforeAll(registerPdfFontsFromDisk);

const SELLER = "ООО «Ромашка»\nМосква, ул. Ленина 1";
const CLIENT = "Ελληνική Εταιρεία ΑΕ";
const DESCRIPTION = "Разработка сайта";

function invoiceIn(font: InvoiceFont): Invoice {
  return {
    ...invoiceDefault,
    theme: { ...invoiceDefault.theme, font },
    title: "Счёт",
    seller: { ...invoiceDefault.seller, content: SELLER },
    client: { ...invoiceDefault.client, content: CLIENT },
    items: [
      {
        id: "a",
        description: DESCRIPTION,
        quantity: 1,
        unit: "шт",
        unitPrice: 1000
      }
    ]
  };
}

// The PDF's text as one string, a space between its runs.
async function printText(invoice: Invoice) {
  const { runs } = await readPdfText(await renderInvoicePdf(invoice));

  return runs.map(run => run.text.trim()).join(" ");
}

describe("text the invoice's font has no glyphs for (issue #318)", () => {
  // Schibsted Grotesk and Libre Baskerville have neither script, Lora has
  // no Greek, and Inter has both.
  it.each<InvoiceFont>([
    "schibsted-grotesk",
    "libre-baskerville",
    "lora",
    "geist-mono",
    "inter"
  ])("prints Cyrillic and Greek as themselves in %s", async font => {
    const text = await printText(invoiceIn(font));

    for (const word of [
      "Счёт",
      "Ромашка",
      "Москва",
      "Ленина",
      "Ελληνική",
      "Εταιρεία",
      "Разработка",
      "сайта",
      "шт"
    ]) {
      expect(text).toContain(word);
    }
  });

  it("prints a payment link in Cyrillic", async () => {
    const text = await printText({
      ...invoiceIn("schibsted-grotesk"),
      paymentDetails: {
        ...invoiceDefault.paymentDetails,
        paymentLink: "https://оплата.рф/pay"
      },
      sections: { ...invoiceDefault.sections, paymentDetails: true }
    });

    expect(text.replaceAll(" ", "")).toContain("https://оплата.рф/pay");
  });

  it("measures the text in the font that prints it", async () => {
    const theme = invoiceDefault.theme;

    await loadInvoicePdfFonts(theme, "Москва");

    const style = pdfRoleStyle(theme, "tableRowLeft");
    const inInter = pdfRoleStyle({ ...theme, font: "inter" }, "tableRowLeft");

    expect(measurePdfText("Москва", style)).toBeCloseTo(
      measurePdfText("Москва", inInter)
    );
    expect(measurePdfText("Tel Москва", style)).toBeCloseTo(
      measurePdfText("Tel ", style) + measurePdfText("Москва", inInter)
    );
  });
});
