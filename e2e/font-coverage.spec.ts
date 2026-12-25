import type { Page } from "@playwright/test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { expect, test } from "./fixtures";
import { gotoEditorReady, gotoEditorSettled } from "./helpers";

// The editor names what the invoice's font can't print and offers the fonts
// that can (issue #227); the PDF sets those characters in a font that has
// them (issue #318).

function fontNote(page: Page) {
  return page.getByRole("status").filter({ hasText: "can’t print" });
}

test("names the characters the font can't print and switches to one that can", async ({
  page
}) => {
  await gotoEditorReady(page);
  await page.getByLabel("To details").fill("Общество «Ромашка»\nΑθήνα");

  const note = fontNote(page);

  await expect(note).toContainText(
    "Schibsted Grotesk can’t print О б щ е с т в о"
  );
  await expect(note).toContainText("so the PDF sets them in Inter.");
  await note.getByRole("button", { name: "Inter" }).click();

  await expect(note).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Font: Inter" })).toBeVisible();
});

// react-pdf drew a character its font has no glyph for as whatever sat at its
// low byte: "Москва" printed ">A:20".
test("the PDF prints Cyrillic and Greek in the default font", async ({
  page
}) => {
  await gotoEditorSettled(page);

  const bytes = await page.evaluate(async () => {
    const api = Reflect.get(window, "raseeda");
    const id: string = await api.createInvoice({
      title: "Счёт",
      seller: { label: "From", content: "ООО «Ромашка»\nМосква" },
      client: { label: "To", content: "Ελληνική Εταιρεία ΑΕ" },
      items: [{ description: "Разработка сайта", quantity: 1, unitPrice: 10 }]
    });
    const pdf: Blob = await api.getPdf(id);

    return Array.from(new Uint8Array(await pdf.arrayBuffer()));
  });
  const pdf = await getDocument({ data: new Uint8Array(bytes), verbosity: 0 })
    .promise;
  const content = await (await pdf.getPage(1)).getTextContent();
  const text = content.items
    .map(item => ("str" in item ? item.str : ""))
    .join(" ");

  for (const word of ["Счёт", "Ромашка", "Москва", "Ελληνική", "Разработка"]) {
    expect(text).toContain(word);
  }
});

test("says what no font prints", async ({ page }) => {
  await gotoEditorReady(page);
  await page.getByLabel("From details").fill("Studio 🚀");

  await expect(
    page.getByRole("status").filter({ hasText: "🚀 won’t print in any font." })
  ).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({
    viewport: { width: 390, height: 664 },
    hasTouch: true,
    isMobile: true
  });

  test("the form says so too", async ({ page }) => {
    await page.goto("/create");
    await page
      .getByRole("textbox", { name: "To details" })
      .fill("Ελληνική Εταιρεία ΑΕ");

    await expect(fontNote(page)).toContainText("Schibsted Grotesk can’t print");
  });
});
