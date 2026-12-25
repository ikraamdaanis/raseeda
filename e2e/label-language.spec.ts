import type { Page } from "@playwright/test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { expect, test } from "./fixtures";
import {
  gotoEditorReady,
  gotoEditorSettled,
  pressShortcut,
  setNumber
} from "./helpers";

// A language preset sets every printed label at once (issue #126); undo
// brings the old ones back in one step.

// Every value typed on the page, labels included, since the page shows them
// in fields even in Preview, but for the few (the title, a long reference)
// that Preview prints as text so they can wrap.
async function pageValues(page: Page) {
  return await page
    .locator("[data-paper]")
    .locator("input, textarea, p[data-field]")
    .evaluateAll(fields =>
      fields.map(field =>
        field instanceof HTMLInputElement ||
        field instanceof HTMLTextAreaElement
          ? field.value
          : field.textContent
      )
    );
}

function languagePicker(page: Page) {
  return page
    .getByRole("complementary", { name: "Inspector" })
    .getByLabel("Language");
}

test("picking German prints every label in German, and undo brings them back", async ({
  page
}) => {
  await gotoEditorReady(page, "Spring retainer");
  await setNumber(page.getByLabel("Tax percentage"), "19");
  await expect(languagePicker(page)).toHaveValue("");

  await languagePicker(page).selectOption("de");

  await expect(page.getByLabel("Invoice title")).toHaveValue("Rechnung");
  await expect(languagePicker(page)).toHaveValue("de");

  await page
    .getByRole("group", { name: "Mode" })
    .getByRole("button", { name: "Preview" })
    .click();

  await expect
    .poll(() => pageValues(page))
    .toEqual(
      expect.arrayContaining([
        "Rechnung",
        "Von",
        "An",
        "Rechnungsnummer",
        "Rechnungsdatum",
        "Fälligkeitsdatum",
        "Beschreibung",
        "Menge",
        "Einzelpreis",
        "Betrag",
        "Zwischensumme",
        "MwSt.",
        "Gesamtbetrag"
      ])
    );
  expect(await pageValues(page)).not.toContain("Invoice No.");

  await page
    .getByRole("group", { name: "Mode" })
    .getByRole("button", { name: "Edit" })
    .click();
  await page.locator("body").click({ position: { x: 1, y: 1 } });
  await pressShortcut(page, "Mod+z");

  await expect(page.getByLabel("Invoice title")).toHaveValue("Spring retainer");
  await expect
    .poll(() => pageValues(page))
    .toEqual(expect.arrayContaining(["Invoice No.", "Subtotal", "Total"]));
  expect(await pageValues(page)).not.toContain("Rechnungsnummer");
});

test("a label renamed after picking a language stays as typed", async ({
  page
}) => {
  await gotoEditorSettled(page);
  await languagePicker(page).selectOption("fr");
  await expect(page.getByLabel("Invoice title")).toHaveValue("Facture");

  await page.getByLabel("Invoice title").fill("Note d'honoraires");

  await expect(page.getByLabel("Invoice title")).toHaveValue(
    "Note d'honoraires"
  );
  await expect(languagePicker(page)).toHaveValue("");
});

test.describe("in a German browser", () => {
  test.use({ locale: "de-DE" });

  test("a new invoice starts in German", async ({ page }) => {
    await page.goto("/create");

    await expect(page.getByLabel("Invoice title")).toHaveValue("Rechnung");
    await expect(languagePicker(page)).toHaveValue("de");
  });
});

// Dates print in the language the labels are in (issue #293), on the page and
// in the PDF alike.
test("a German invoice writes its dates in German, and in English once it's English", async ({
  page
}) => {
  await gotoEditorSettled(page);

  const bytes = await page.evaluate(async () => {
    const api = Reflect.get(window, "raseeda");
    const id: string = await api.createInvoice({
      language: "de",
      invoiceDate: "2026-12-25",
      dueDate: "2027-01-24",
      servicePeriod: "2026-10-01/2026-10-31",
      sections: { servicePeriod: true },
      items: [{ description: "Arbeit", quantity: 1, unitPrice: 100 }]
    });
    const pdf: Blob = await api.getPdf(id);

    return Array.from(new Uint8Array(await pdf.arrayBuffer()));
  });
  const pdf = await getDocument({ data: new Uint8Array(bytes) }).promise;
  const content = await (await pdf.getPage(1)).getTextContent();
  const printed = content.items.map(item => ("str" in item ? item.str : ""));

  expect(printed).toContain("25. Dez. 2026");
  expect(printed).toContain("24. Jan. 2027");
  expect(printed).toContain("1.–31. Oktober 2026");

  const paper = page.locator("[data-paper]");

  await expect(
    paper.getByRole("button", { name: "Rechnungsdatum, 25. Dez. 2026" })
  ).toBeVisible();
  await expect(
    paper.getByRole("button", {
      name: "Leistungszeitraum, 1.–31. Oktober 2026"
    })
  ).toBeVisible();

  await languagePicker(page).selectOption("en");

  await expect(
    paper.getByRole("button", { name: "Date, 25 Dec 2026" })
  ).toBeVisible();
  await expect(
    paper.getByRole("button", { name: "Service period, 1–31 October 2026" })
  ).toBeVisible();
});
