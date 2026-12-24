import type { Page } from "@playwright/test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { expect, test } from "./fixtures";
import { gotoEditorSettled } from "./helpers";

// The editor's page and the PDF are two drawings of one design (issue #272):
// each keeps its own table of part variants. These tests open one invoice in
// both and compare where its text sits, so a variant built on one side only,
// or built differently, fails here rather than in someone's download.

// How far an edge may sit from its twin, in points. The page's fields carry a
// border the PDF's text doesn't, which accounts for about 1.5.
const TOLERANCE = 3;

const SELLER = "Marlow Studio";
const CLIENT = "Fernhill Press";
const NUMBER = "INV-0043";
const NOTES = "Thank you for the commission.";

function invoiceWith(items: { description: string; unitPrice: number }[]) {
  return {
    title: "Invoice",
    number: NUMBER,
    seller: { label: "From", content: `${SELLER}\n214 Wythe Avenue` },
    client: { label: "To", content: `${CLIENT}\n88 NW Davis Street` },
    items: items.map(item => ({ ...item, quantity: 1 })),
    notes: { label: "Notes", content: NOTES },
    sections: { notes: true }
  };
}

// Makes the invoice through the editor's API, leaves it open on the page and
// returns its PDF.
async function openWithPdf(page: Page, invoice: object) {
  await gotoEditorSettled(page);

  const bytes = await page.evaluate(async data => {
    const api = Reflect.get(window, "raseeda");
    const id: string = await api.createInvoice(data);
    const pdf: Blob = await api.getPdf(id);

    return Array.from(new Uint8Array(await pdf.arrayBuffer()));
  }, invoice);

  await expect(page.locator("[data-paper] textarea").first()).toHaveValue(
    new RegExp(SELLER)
  );

  return new Uint8Array(bytes);
}

// Where each of the texts sits on the editor's page, in points from the
// page's left and top edges: a field by its text box, anything else by the
// text itself.
async function readPage(page: Page, texts: string[]) {
  return page.evaluate(wanted => {
    const paper = document.querySelector<HTMLElement>("[data-paper]");

    if (!paper) throw new Error("The editor has no page");

    const paperBox = paper.getBoundingClientRect();
    // The page is zoomed to fit, and is A4's 595.28 points across.
    const points = 595.28 / paperBox.width;
    const found = new Map<
      string,
      { left: number; right: number; top: number }
    >();

    function note(text: string, left: number, right: number, top: number) {
      if (found.has(text)) throw new Error(`"${text}" is on the page twice`);

      found.set(text, {
        left: (left - paperBox.left) * points,
        right: (right - paperBox.left) * points,
        top: (top - paperBox.top) * points
      });
    }

    for (const field of paper.querySelectorAll<
      HTMLInputElement | HTMLTextAreaElement
    >("input, textarea")) {
      const text = wanted.find(candidate =>
        field.value.split("\n").includes(candidate)
      );

      if (!text) continue;

      const box = field.getBoundingClientRect();
      const style = getComputedStyle(field);
      const scale = box.width / field.offsetWidth;
      const inset = (side: "left" | "right" | "top") =>
        (parseFloat(style.getPropertyValue(`padding-${side}`)) +
          parseFloat(style.getPropertyValue(`border-${side}-width`))) *
        scale;

      note(
        text,
        box.left + inset("left"),
        box.right - inset("right"),
        box.top + inset("top")
      );
    }

    const walker = document.createTreeWalker(paper, NodeFilter.SHOW_TEXT);

    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const content = node.textContent?.trim();
      const text = wanted.find(candidate => candidate === content);

      if (!text) continue;

      const range = document.createRange();

      range.selectNodeContents(node);

      const box = range.getBoundingClientRect();

      if (box.width > 0) note(text, box.left, box.right, box.top);
    }

    return Object.fromEntries(found);
  }, texts);
}

// Where each of the texts sits in the PDF, in points from its page's left and
// top edges.
async function readPdf(bytes: Uint8Array, texts: string[]) {
  const pdf = await getDocument({ data: bytes }).promise;
  const found = new Map<
    string,
    { page: number; left: number; right: number; top: number }
  >();

  for (let number = 1; number <= pdf.numPages; number++) {
    const pdfPage = await pdf.getPage(number);
    const { height } = pdfPage.getViewport({ scale: 1 });
    const content = await pdfPage.getTextContent();

    for (const item of content.items) {
      if (!("str" in item) || !texts.includes(item.str)) continue;
      if (found.has(item.str)) throw new Error(`"${item.str}" prints twice`);

      found.set(item.str, {
        page: number,
        left: item.transform[4],
        right: item.transform[4] + item.width,
        top: height - item.transform[5] - item.height
      });
    }
  }

  return { pages: pdf.numPages, found: Object.fromEntries(found) };
}

function inReadingOrder<TPlace extends { page?: number; top: number }>(
  texts: string[],
  places: Record<string, TPlace>
) {
  return [...texts].sort(
    (a, b) =>
      (places[a].page ?? 1) - (places[b].page ?? 1) ||
      places[a].top - places[b].top
  );
}

// Checks the texts that start at a left edge, the ones that end at a right
// edge, and that the ones running down the page come in the same order.
async function expectSamePlaces(
  page: Page,
  bytes: Uint8Array,
  { fromLeft, fromRight, inOrder }: Record<string, string[]>
) {
  const texts = [...new Set([...fromLeft, ...fromRight, ...inOrder])];
  const onPage = await readPage(page, texts);
  const inPdf = await readPdf(bytes, texts);

  for (const text of texts) {
    expect(onPage[text], `"${text}" on the page`).toBeDefined();
    expect(inPdf.found[text], `"${text}" in the PDF`).toBeDefined();
  }

  for (const text of fromLeft) {
    expect(
      Math.abs(onPage[text].left - inPdf.found[text].left),
      `left edge of "${text}"`
    ).toBeLessThanOrEqual(TOLERANCE);
  }

  for (const text of fromRight) {
    expect(
      Math.abs(onPage[text].right - inPdf.found[text].right),
      `right edge of "${text}"`
    ).toBeLessThanOrEqual(TOLERANCE);
  }

  expect(inReadingOrder(inOrder, onPage)).toEqual(
    inReadingOrder(inOrder, inPdf.found)
  );

  return inPdf;
}

// Where each layout sets the title and the number: against the left margin,
// or against the right.
const LAYOUTS = {
  classic: { title: "left", number: "left" },
  ledger: { title: "left", number: "left" },
  columns: { title: "right", number: "right" },
  band: { title: "left", number: "left" },
  strip: { title: "left", number: "left" },
  card: { title: "left", number: "left" }
} as const;

// What to compare for a layout: the texts that start at a left edge, the ones
// that end at a right edge, and the ones that run down the page in one order
// whatever the layout.
function placesOf(
  layout: keyof typeof LAYOUTS,
  { first, last, subtotal }: { first: string; last: string; subtotal: string }
) {
  const { title, number } = LAYOUTS[layout];
  const sided = [
    { text: "Invoice", side: title },
    { text: NUMBER, side: number }
  ];

  return {
    fromLeft: [
      ...sided.filter(({ side }) => side === "left").map(({ text }) => text),
      SELLER,
      CLIENT,
      first,
      last,
      NOTES
    ],
    fromRight: [
      ...sided.filter(({ side }) => side === "right").map(({ text }) => text),
      subtotal
    ],
    inOrder: ["Invoice", SELLER, first, last, subtotal, NOTES]
  };
}

for (const layout of Object.keys(LAYOUTS) as (keyof typeof LAYOUTS)[]) {
  test.describe(`the ${layout} layout`, () => {
    test("puts an invoice's text in the same places on the page and in the PDF", async ({
      page
    }) => {
      const bytes = await openWithPdf(page, {
        ...invoiceWith([
          { description: "Editorial illustrations", unitPrice: 2700 },
          { description: "Cover artwork", unitPrice: 1800 }
        ]),
        theme: { layout }
      });

      const pdf = await expectSamePlaces(
        page,
        bytes,
        placesOf(layout, {
          first: "Editorial illustrations",
          last: "Cover artwork",
          subtotal: "$4,500.00"
        })
      );

      expect(pdf.pages).toBe(1);
    });

    test("keeps its places when the invoice runs onto a second page", async ({
      page
    }) => {
      const items = Array.from({ length: 30 }, (_, index) => ({
        description: `Proofreading, chapter ${index + 1}`,
        unitPrice: 101
      }));
      const bytes = await openWithPdf(page, {
        ...invoiceWith(items),
        theme: { layout }
      });
      const first = items[0].description;
      const last = items[29].description;

      const pdf = await expectSamePlaces(
        page,
        bytes,
        placesOf(layout, { first, last, subtotal: "$3,030.00" })
      );

      expect(pdf.pages).toBe(2);
      expect(pdf.found[first].page).toBe(1);
      expect(pdf.found[NOTES].page).toBe(2);
    });
  });
}
