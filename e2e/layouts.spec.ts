import type { Locator, Page } from "@playwright/test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { expect, test } from "./fixtures";
import { gotoEditorReady, gotoEditorSettled, pressShortcut } from "./helpers";

// The layout picker in the inspector's Style section (issue #273).

const SELLER_EMAIL = "accounts@marlowstudio.example.com";
const CLIENT_EMAIL = "billing@fernhillpress.example.com";
const PARTIES = {
  seller: {
    label: "From",
    content: `Marlow Studio\n214 Wythe Avenue\nBrooklyn NY 11249\n${SELLER_EMAIL}`
  },
  client: {
    label: "To",
    content: `Fernhill Press\n88 NW Davis Street\nPortland OR 97209\n${CLIENT_EMAIL}`
  }
};
const SECOND_CURRENCY = {
  currency: "€",
  currencyCode: "EUR",
  currencyConversion: {
    currency: "$",
    currencyCode: "USD",
    rate: 1.08,
    date: "2026-11-26",
    showRate: true
  }
};

// Makes the invoice through the editor's API, leaves it open on the page and
// returns every piece of text its PDF prints, with where it sits in points
// from its page's left and top edges.
async function printWithPdf(page: Page, invoice: object) {
  const bytes = await page.evaluate(async data => {
    const api = Reflect.get(window, "raseeda");
    const id: string = await api.createInvoice(data);
    const pdf: Blob = await api.getPdf(id);

    return Array.from(new Uint8Array(await pdf.arrayBuffer()));
  }, invoice);
  const pdf = await getDocument({ data: new Uint8Array(bytes) }).promise;
  const texts: {
    text: string;
    left: number;
    right: number;
    top: number;
    bottom: number;
  }[] = [];
  const first = await pdf.getPage(1);
  const { width, height } = first.getViewport({ scale: 1 });

  for (const item of (await first.getTextContent()).items) {
    if (!("str" in item) || !item.str.trim()) continue;

    texts.push({
      text: item.str,
      left: item.transform[4],
      right: item.transform[4] + item.width,
      top: height - item.transform[5] - item.height,
      bottom: height - item.transform[5]
    });
  }

  return { width, texts };
}

async function openWithPdf(page: Page, invoice: object) {
  await gotoEditorSettled(page);

  return printWithPdf(page, invoice);
}

// The page's own width and the box of something on it, in the page's pixels
// before it's zoomed.
async function boxOnPaper(page: Page, target: Locator) {
  await expect(page.locator("[data-paper]")).toHaveCount(1);

  // Both read at once: the page can still be moving or changing size.
  return target.evaluate(element => {
    const paper = document.querySelector("[data-paper]");

    if (!paper) throw new Error("Not on the page");

    const paperBox = paper.getBoundingClientRect();
    const box = element.getBoundingClientRect();

    return {
      paperWidth: paperBox.width,
      left: box.left - paperBox.left,
      right: box.right - paperBox.left,
      top: box.top - paperBox.top,
      bottom: box.bottom - paperBox.top,
      width: box.width
    };
  });
}

test("picking a layout rearranges the page, and one undo puts it back", async ({
  page
}) => {
  await gotoEditorReady(page);

  const layouts = page.getByRole("group", { name: "Layout" });
  const classic = layouts.getByRole("button", { name: "Classic" });
  const band = layouts.getByRole("button", { name: "Band" });
  const amountBlock = page.locator("[data-paper] [data-field-area='pricing']");

  await expect(classic).toHaveAttribute("aria-pressed", "true");
  await expect(amountBlock).toHaveCount(1);

  await band.click();

  // The band leads with what is owed, above the totals that also say it.
  await expect(band).toHaveAttribute("aria-pressed", "true");
  await expect(amountBlock).toHaveCount(2);
  await expect(page.getByLabel("Invoice title")).toHaveValue("Test invoice");

  await pressShortcut(page, "Mod+z");

  await expect(classic).toHaveAttribute("aria-pressed", "true");
  await expect(amountBlock).toHaveCount(1);
});

test("a look that's changed reads as Custom and keeps its layout marked", async ({
  page
}) => {
  await gotoEditorReady(page);

  const layouts = page.getByRole("group", { name: "Layout" });

  await layouts.getByRole("button", { name: "Card" }).click();
  await expect(page.getByText("Custom", { exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Large", exact: true }).click();

  await expect(page.getByText("Custom", { exact: true })).toBeVisible();
  await expect(layouts.getByRole("button", { name: "Card" })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
});

// A control that hangs off a row belongs to the box the row is in.
test("editing controls stay inside the box their row is in", async ({
  page
}) => {
  await gotoEditorReady(page);

  const layouts = page.getByRole("group", { name: "Layout" });
  const isInside = async (control: Locator, box: Locator) => {
    const inner = await control.boundingBox();
    const outer = await box.boundingBox();

    if (!inner || !outer) return false;

    return (
      inner.x >= outer.x &&
      inner.y >= outer.y &&
      inner.x + inner.width <= outer.x + outer.width &&
      inner.y + inner.height <= outer.y + outer.height
    );
  };

  await layouts.getByRole("button", { name: "Band" }).click();

  const totals = page
    .locator("[data-paper] [data-field-area='pricing']")
    .last()
    .locator("xpath=..");

  expect(
    await isInside(
      page.getByRole("button", { name: "Toggle tax per line" }),
      totals
    )
  ).toBe(true);
  expect(
    await isInside(
      page.getByRole("button", { name: "Hide logo" }),
      page.locator("[data-paper] [data-field-area='logo']")
    )
  ).toBe(true);

  await layouts.getByRole("button", { name: "Strip" }).click();

  const details = page.locator("[data-paper] [data-field-area='details']");

  for (const hide of await details
    .getByRole("button", { name: /^Hide / })
    .all()) {
    expect(await isInside(hide, details)).toBe(true);
  }
});

// The strip sets what is owed beside the two parties. The parties keep three
// fifths of the row between them, so each column is over a fifth of the
// page's width and holds an everyday email address on one line; a figure too
// long for what they leave drops under them, on the page and in the PDF
// alike (issue #289).
const EVERYDAY_PARTIES = {
  seller: {
    label: "From",
    content: "Marlow Studio\n214 Wythe Avenue\nhello@marlowstudio.com"
  },
  client: {
    label: "To",
    content: "Fernhill Press\n88 NW Davis Street\nbilling@fernhillpress.com"
  }
};

for (const { name, invoice, figure, sits } of [
  {
    name: "a second currency",
    invoice: {
      ...PARTIES,
      ...SECOND_CURRENCY,
      items: [{ description: "Work", quantity: 1, unitPrice: 12500 }],
      sections: { currencyConversion: true }
    },
    figure: "€12,500.00 / $13,500.00",
    sits: "under"
  },
  {
    name: "seven-figure amounts",
    invoice: {
      ...PARTIES,
      ...SECOND_CURRENCY,
      items: [{ description: "Work", quantity: 1, unitPrice: 1234567.89 }],
      sections: { currencyConversion: true }
    },
    figure: "€1,234,567.89 / $1,333,333.32",
    sits: "under"
  },
  {
    name: "the longest figure that fits",
    invoice: {
      ...EVERYDAY_PARTIES,
      items: [{ description: "Work", quantity: 1, unitPrice: 2111 }]
    },
    figure: "$2,111.00 USD",
    sits: "beside"
  },
  {
    name: "a figure just too long to fit",
    invoice: {
      ...EVERYDAY_PARTIES,
      items: [{ description: "Work", quantity: 1, unitPrice: 21111 }]
    },
    figure: "$21,111.00 USD",
    sits: "under"
  },
  {
    name: "a nine-figure amount",
    invoice: {
      ...EVERYDAY_PARTIES,
      items: [{ description: "Work", quantity: 1, unitPrice: 111111111 }]
    },
    figure: "$111,111,111.00 USD",
    sits: "under"
  }
] as const) {
  test(`the strip keeps both parties readable beside ${name}`, async ({
    page
  }) => {
    const pdf = await openWithPdf(page, {
      ...invoice,
      theme: { layout: "strip" }
    });
    const paper = page.locator("[data-paper]");
    const seller = await boxOnPaper(
      page,
      paper.locator("[data-field='seller.content']")
    );
    const client = await boxOnPaper(
      page,
      paper.locator("[data-field='client.content']")
    );

    // Each column is over a fifth of the page, and the two with the gap
    // between them over half of it.
    for (const column of [seller, client]) {
      expect(column.width / column.paperWidth).toBeGreaterThan(0.22);
    }

    expect((client.right - seller.left) / seller.paperWidth).toBeGreaterThan(
      0.5
    );

    const block = await boxOnPaper(
      page,
      paper.locator("[data-field-area='pricing']").first()
    );

    expect(block.left).toBeGreaterThanOrEqual(0);
    expect(block.right).toBeLessThanOrEqual(block.paperWidth);
    expect(block.top < seller.bottom ? "beside" : "under").toBe(sits);

    // In the PDF neither address is broken inside a word, and the figure
    // stays on the page, on the same side of the parties as in the editor.
    const emails = [invoice.seller, invoice.client].map(
      party => party.content.split("\n").at(-1) ?? ""
    );
    const printed = pdf.texts.map(({ text }) => text);
    const amount = pdf.texts.find(({ text }) => text === figure);
    const lastLine = pdf.texts.find(({ text }) => text === emails[0]);

    expect(printed).toEqual(expect.arrayContaining(emails));
    expect(amount?.left).toBeGreaterThan(40);
    expect(amount?.right).toBeLessThan(pdf.width - 39);
    expect(
      (amount?.top ?? 0) < (lastLine?.bottom ?? 0) ? "beside" : "under"
    ).toBe(sits);
  });
}

// The band sets what is owed beside the title, and a document type's own
// title fits whatever the language, the figure dropping under it when the two
// don't fit side by side (issue #291).
test("the band fits every document type's title beside a second currency", async ({
  page
}) => {
  test.slow();
  await gotoEditorSettled(page);

  const title = page.getByLabel("Invoice title");

  for (const documentType of [
    "invoice",
    "quote",
    "proforma-invoice",
    "receipt",
    "credit-note"
  ]) {
    for (const language of ["en", "de", "fr", "es", "it", "nl", "pt", "pl"]) {
      const pdf = await printWithPdf(page, {
        ...PARTIES,
        ...SECOND_CURRENCY,
        documentType,
        language,
        number: `${documentType}-${language}`,
        items: [{ description: "Work", quantity: 1, unitPrice: 12500 }],
        sections: { currencyConversion: true },
        theme: { layout: "band" }
      });

      await expect(
        page.locator("[data-paper] [data-field='number']")
      ).toHaveValue(`${documentType}-${language}`);

      const printed = await title.inputValue();
      const isClipped = await title.evaluate(
        field => field.scrollWidth > field.clientWidth
      );

      expect(isClipped, `"${printed}" on the page`).toBe(false);
      expect(
        pdf.texts.map(({ text }) => text),
        `"${printed}" in the PDF`
      ).toContain(printed);
    }
  }
});

// The band's totals sit in a tinted box, and the rate line is in it on the
// page and in the PDF alike (issue #292).
test("the band prints the exchange rate inside the totals box", async ({
  page
}) => {
  const pdf = await openWithPdf(page, {
    ...PARTIES,
    ...SECOND_CURRENCY,
    items: [{ description: "Work", quantity: 1, unitPrice: 12500 }],
    sections: { currencyConversion: true },
    theme: { layout: "band" }
  });
  const rate = pdf.texts.find(({ text }) => text.startsWith("Exchange rate"));
  const totals = pdf.texts.filter(
    ({ text }) => text === "€12,500.00 / $13,500.00"
  );

  // The rate ends where the rows' figures end, inside the box's padding, as
  // it does on the page.
  expect(rate).toBeDefined();
  expect(totals.at(-1)?.right).toBeCloseTo(rate?.right ?? 0, 0);

  await page
    .getByRole("group", { name: "Mode" })
    .getByRole("button", { name: "Preview" })
    .click();

  const paper = page.locator("[data-paper]");
  const onPage = await boxOnPaper(
    page,
    paper.getByText("Exchange rate", { exact: false }).last()
  );
  const points = pdf.width / onPage.paperWidth;

  expect(Math.abs(onPage.right * points - (rate?.right ?? 0))).toBeLessThan(3);
});

// Beside a payment QR code the bank rows have the page's whole width, as in
// Classic, so an IBAN is never cut short (issue #290).
const BANK = {
  bankName: "Commerzbank",
  accountName: "Marlow Studio Ltd",
  iban: "DE89370400440532013000",
  bic: "COBADEFFXXX"
};

for (const layout of ["ledger", "columns", "band", "strip", "card"]) {
  test(`the ${layout} layout prints the bank rows in full beside a payment QR code`, async ({
    page
  }) => {
    const invoice = {
      ...PARTIES,
      currency: "€",
      currencyCode: "EUR",
      items: [{ description: "Work", quantity: 1, unitPrice: 1000 }],
      paymentDetails: BANK,
      notes: { label: "Notes", content: "Thank you for the commission." },
      theme: { layout }
    };
    const pdf = await openWithPdf(page, {
      ...invoice,
      sections: { paymentDetails: true, paymentQrCode: true, notes: true }
    });
    const paper = page.locator("[data-paper]");
    const printed = pdf.texts.map(({ text }) => text);

    for (const [field, value] of Object.entries(BANK)) {
      const input = paper.locator(`[data-field='paymentDetails.${field}']`);

      await expect(input).toHaveValue(value);
      expect(
        await input.evaluate(row => row.scrollWidth > row.clientWidth),
        `${field} is cut short on the page`
      ).toBe(false);
      expect(printed).toContain(value);
    }

    // The code keeps its size: 2.5cm of an A4 page's 21cm, quiet zone aside.
    const code = await boxOnPaper(
      page,
      page.getByRole("img", { name: "Payment QR code" })
    );

    expect(code.width / code.paperWidth).toBeGreaterThan(25 / 210);
    expect(code.width / code.paperWidth).toBeLessThan(33 / 210);

    // With no code the foot is back in two columns: the notes beside the
    // payment details.
    const plain = await printWithPdf(page, {
      ...invoice,
      sections: { paymentDetails: true, notes: true }
    });
    const place = (text: string) =>
      plain.texts.find(found => found.text === text);

    await expect(
      page.getByRole("img", { name: "Payment QR code" })
    ).toHaveCount(0);
    expect(place("Thank you for the commission.")?.left).toBeGreaterThan(
      plain.width / 2
    );
    expect(place("Thank you for the commission.")?.top).toBeLessThan(
      place(BANK.bic)?.top ?? 0
    );
  });
}

// Typing the bank rows is what makes a code printable, so the foot goes from
// two columns to stacked mid-word. The field being typed in has to live
// through that (issue #290).
for (const layout of ["ledger", "band"]) {
  test(`the ${layout} layout keeps the field being typed in when a payment QR code appears`, async ({
    page
  }) => {
    await openWithPdf(page, {
      currency: "€",
      currencyCode: "EUR",
      items: [{ description: "Work", quantity: 1, unitPrice: 1000 }],
      sections: { paymentDetails: true, paymentQrCode: true, notes: true },
      theme: { layout }
    });

    const paper = page.locator("[data-paper]");
    const accountName = paper.locator(
      "[data-field='paymentDetails.accountName']"
    );
    const iban = paper.locator("[data-field='paymentDetails.iban']");
    const code = page.getByRole("img", { name: "Payment QR code" });

    await paper.getByRole("button", { name: "More bank fields" }).click();
    await expect(
      paper.getByRole("button", { name: "More bank fields" })
    ).toHaveCount(0);

    // The code appears on the IBAN's last character.
    await accountName.click();
    await accountName.pressSequentially(BANK.accountName);
    await expect(accountName).toBeFocused();
    await iban.click();

    for (const character of BANK.iban) {
      await page.keyboard.type(character);
      await expect(iban).toBeFocused();
    }

    await expect(iban).toHaveValue(BANK.iban);
    await expect(code).toBeVisible();

    // It goes with the account name and is back on the name's first letter.
    await accountName.fill("");
    await expect(code).toHaveCount(0);
    await expect(accountName).toBeFocused();

    for (const character of BANK.accountName) {
      await page.keyboard.type(character);
      await expect(accountName).toBeFocused();
    }

    await expect(accountName).toHaveValue(BANK.accountName);
    await expect(code).toBeVisible();
    await expect(
      paper.getByRole("button", { name: "More bank fields" })
    ).toHaveCount(0);
  });
}
