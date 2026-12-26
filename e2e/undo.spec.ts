import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import {
  addLineItem,
  gotoEditorReady,
  gotoEditorSettled,
  openFileMenu,
  pressShortcut,
  savedContains
} from "./helpers";

// Undo and redo for the whole invoice: ⌘Z and ⇧⌘Z (Ctrl+Z, Ctrl+Y elsewhere)
// inside fields and out, one step per field and pause, with focus and the
// caret back where the change was.

const UNDO = "Mod+z";
const REDO = "Mod+Shift+z";

// A 1x1 transparent PNG.
const PNG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC",
  "base64"
);

// The caret goes back on the frame after the undo, so poll this.
async function selection(page: Page) {
  return await page.evaluate(() => {
    const element = document.activeElement;

    return element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement
      ? [element.selectionStart, element.selectionEnd]
      : null;
  });
}

test("⌘Z inside a field undoes typing a pause at a time, caret and all", async ({
  page
}) => {
  await gotoEditorSettled(page);

  const title = page.getByLabel("Invoice title");

  await title.click();
  await title.press("ControlOrMeta+a");
  await title.pressSequentially("Hello", { delay: 30 });
  // A pause longer than 500ms ends the step.
  await page.waitForTimeout(700);
  await title.pressSequentially(" world", { delay: 30 });

  await pressShortcut(page, UNDO);

  await expect(title).toHaveValue("Hello");
  await expect(title).toBeFocused();
  await expect.poll(() => selection(page)).toEqual([5, 5]);

  await pressShortcut(page, UNDO);

  await expect(title).toHaveValue("Invoice");
  // The caret goes back to before the step: the whole title was selected.
  await expect.poll(() => selection(page)).toEqual([0, 7]);

  await pressShortcut(page, REDO);

  await expect(title).toHaveValue("Hello");
  await expect.poll(() => selection(page)).toEqual([5, 5]);
});

test("focus moving to another field ends the step", async ({ page }) => {
  await gotoEditorSettled(page);
  await page.getByLabel("Invoice title").fill("Quote");
  await page.getByLabel("From details").fill("Acme Inc.");
  await page.getByLabel("Invoice title").fill("Quote 2");

  await pressShortcut(page, UNDO);
  await expect(page.getByLabel("Invoice title")).toHaveValue("Quote");
  await pressShortcut(page, UNDO);
  await expect(page.getByLabel("From details")).toHaveValue("");
  await expect(page.getByLabel("From details")).toBeFocused();
});

test("undo works outside fields and puts focus back on what changed", async ({
  page
}) => {
  await gotoEditorSettled(page);
  await page.getByLabel("Invoice title").fill("Changed");
  await page.locator("main").click({ position: { x: 4, y: 4 } });

  await expect(page.getByLabel("Invoice title")).not.toBeFocused();

  await pressShortcut(page, UNDO);

  await expect(page.getByLabel("Invoice title")).toHaveValue("Invoice");
  await expect(page.getByLabel("Invoice title")).toBeFocused();
});

test("a removed row comes back, and the table flashes", async ({ page }) => {
  await gotoEditorReady(page);
  await addLineItem(page);
  await page.getByLabel("Item, item 2").fill("Second row");
  await page.getByRole("button", { name: "Remove item 2" }).click();

  await expect(page.getByLabel("Item, item 2")).toHaveCount(0);

  await pressShortcut(page, UNDO);

  await expect(page.getByLabel("Item, item 2")).toHaveValue("Second row");
  await expect(page.locator('[data-field-area="items"]')).toHaveAttribute(
    "data-history-flash",
    ""
  );
});

// Preview prints the title as text, which can't take focus.
test("undoing a field Preview prints as text flashes it", async ({ page }) => {
  await gotoEditorSettled(page);
  await page.getByLabel("Invoice title").fill("Changed");
  await page
    .getByRole("group", { name: "Mode" })
    .getByRole("button", { name: "Preview" })
    .click();

  const title = page.locator('[data-paper] [data-field="title"]');

  await expect(title).toHaveText("Changed");

  await pressShortcut(page, UNDO);

  await expect(title).toHaveText("Invoice");
  await expect(page.locator('[data-field-area="title"]')).toHaveAttribute(
    "data-history-flash",
    ""
  );
});

test("a part added on the page goes again with undo", async ({ page }) => {
  await gotoEditorReady(page);

  await page.getByRole("button", { name: "Add to the footer" }).click();
  await page.getByRole("menuitem", { name: "Notes" }).click();
  await expect(page.getByLabel("Notes content")).toBeVisible();

  await pressShortcut(page, UNDO);

  await expect(page.getByLabel("Notes content")).toHaveCount(0);

  await pressShortcut(page, REDO);

  await expect(page.getByLabel("Notes content")).toBeVisible();
});

test("a number field shows the stored number after undo, never a stale draft", async ({
  page
}) => {
  await gotoEditorReady(page);

  const quantity = page.getByLabel("Quantity, item 1");
  const price = page.getByLabel("Unit Price, item 1");

  await price.click();
  await price.press("ControlOrMeta+a");
  await price.pressSequentially("100");
  await quantity.click();
  await quantity.press("ControlOrMeta+a");
  await quantity.pressSequentially("35");

  await expect(page.getByLabel("Amount, item 1")).toContainText("3,500");

  // Still focused, still holding the typed draft.
  await pressShortcut(page, UNDO);

  await expect(quantity).toBeFocused();
  await expect(quantity).toHaveValue("1");
  await expect(page.getByLabel("Amount, item 1")).toContainText("100.00");

  await pressShortcut(page, UNDO);

  await expect(price).toBeFocused();
  await expect(price).toHaveValue("$0");
  await expect(page.getByLabel("Amount, item 1")).toContainText("0.00");

  await pressShortcut(page, REDO);
  await pressShortcut(page, REDO);

  await expect(quantity).toHaveValue("35");
  await quantity.blur();
  await expect(page.getByLabel("Amount, item 1")).toContainText("3,500");
});

test("a pricing field follows undo while focused", async ({ page }) => {
  await gotoEditorReady(page);

  const tax = page.getByLabel("Tax percentage");

  await tax.click();
  await tax.press("ControlOrMeta+a");
  await tax.pressSequentially("20");

  await pressShortcut(page, UNDO);

  await expect(tax).toBeFocused();
  await expect(tax).toHaveValue("");
});

test("undoing a logo removal brings the logo back, even after a reload", async ({
  page
}) => {
  await gotoEditorReady(page);
  await page.locator('input[type="file"]').setInputFiles({
    name: "logo.png",
    mimeType: "image/png",
    buffer: PNG_BYTES
  });

  const logo = page.getByRole("img", { name: "Invoice logo" });

  await expect(logo).toBeVisible();

  await page.getByRole("button", { name: "Remove invoice logo" }).click();
  await expect(logo).toHaveCount(0);

  await pressShortcut(page, UNDO);

  await expect(logo).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.querySelector<HTMLImageElement>("img[alt='Invoice logo']")
            ?.complete
      )
    )
    .toBe(true);

  await page.waitForTimeout(800);
  await page.reload();

  await expect(page.getByRole("img", { name: "Invoice logo" })).toBeVisible();
});

test("undo and redo sit in the project menu, naming the change", async ({
  page
}) => {
  await gotoEditorSettled(page);
  await openFileMenu(page);

  await expect(page.getByRole("menuitem", { name: /^Undo/ })).toBeDisabled();
  await page.keyboard.press("Escape");

  await page.getByLabel("Invoice title").fill("Named change");
  await openFileMenu(page);

  const undo = page.getByRole("menuitem", {
    name: /Undo change to Invoice title/
  });

  await expect(undo).toBeEnabled();
  await expect(page.getByRole("menuitem", { name: /^Redo/ })).toBeDisabled();
  await undo.click();

  await expect(page.getByLabel("Invoice title")).toHaveValue("Invoice");
});

test("quick actions offer undo and redo", async ({ page }) => {
  await gotoEditorSettled(page);
  await page.getByLabel("Invoice title").fill("From the palette");
  await page.getByLabel("Invoice title").blur();
  await pressShortcut(page, "Mod+k");

  const palette = page.getByRole("dialog", { name: "Quick actions" });

  await palette
    .getByRole("option", { name: /Undo change to Invoice title/ })
    .click();

  await expect(page.getByLabel("Invoice title")).toHaveValue("Invoice");
});

test("an undo is saved like any edit", async ({ page }) => {
  await gotoEditorReady(page, "Saved title");
  await page.getByLabel("Invoice title").fill("Then undone");
  await expect.poll(() => savedContains(page, "Then undone")).toBe(true);

  await pressShortcut(page, UNDO);

  await expect.poll(() => savedContains(page, "Then undone")).toBe(false);
  expect(await savedContains(page, "Saved title")).toBe(true);
});

test("the browser's Edit menu undo goes through the app's history", async ({
  page
}) => {
  await gotoEditorSettled(page);

  const title = page.getByLabel("Invoice title");

  await title.fill("From the menu");

  // Edit > Undo, the context menu and iOS's shake send this with no key.
  await title.evaluate(field => {
    field.dispatchEvent(
      new InputEvent("beforeinput", {
        inputType: "historyUndo",
        bubbles: true,
        cancelable: true
      })
    );
  });

  await expect(title).toHaveValue("Invoice");
});

test("dialogs and the library search keep their own undo", async ({ page }) => {
  await gotoEditorSettled(page);
  await page.getByLabel("Invoice title").fill("Untouched by dialogs");

  const search = page.getByPlaceholder("Search documents");

  // Typed for real: WebKit keeps one undo stack for the whole page, so the
  // field's own typing has to be on top of it. These fields use the browser's
  // own undo, so its key is the one for the machine the browser runs on.
  if (await search.isVisible()) {
    await search.pressSequentially("abc");
    await search.press("ControlOrMeta+z");

    await expect(search).toHaveValue("");

    await expect(page.getByLabel("Invoice title")).toHaveValue(
      "Untouched by dialogs"
    );
  }

  await pressShortcut(page, "Mod+k");
  await page
    .getByPlaceholder("Type a command or search")
    .pressSequentially("zoom");
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("Escape");

  await expect(page.getByLabel("Invoice title")).toHaveValue(
    "Untouched by dialogs"
  );
});

test.describe("on Windows and Linux", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "platform", { get: () => "Win32" });
      Object.defineProperty(navigator, "userAgent", {
        get: () =>
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36"
      });
    });
  });

  test("Ctrl+Z undoes, and Ctrl+Y and Ctrl+Shift+Z redo", async ({ page }) => {
    await gotoEditorSettled(page);

    const title = page.getByLabel("Invoice title");

    await title.fill("Windows edit");
    await page.keyboard.press("Control+z");
    await expect(title).toHaveValue("Invoice");
    await page.keyboard.press("Control+y");
    await expect(title).toHaveValue("Windows edit");
    await page.keyboard.press("Control+z");
    await page.keyboard.press("Control+Shift+z");
    await expect(title).toHaveValue("Windows edit");
  });
});

test.describe("on a phone", () => {
  test.use({
    viewport: { width: 390, height: 664 },
    hasTouch: true,
    isMobile: true
  });

  test("undo and redo sit atop the document menu, which stays open as they're tapped", async ({
    page
  }) => {
    await gotoEditorSettled(page);

    const menuButton = page.getByRole("button", { name: "Document menu" });
    const undo = page.getByRole("menuitem", { name: /^Undo/ });
    const redo = page.getByRole("menuitem", { name: /^Redo/ });

    await menuButton.tap();
    await expect(undo).toBeVisible();
    await expect(undo).toBeDisabled();
    await expect(redo).toBeDisabled();
    await page.keyboard.press("Escape");

    const title = page.getByRole("textbox", { name: "Invoice title" });

    await title.fill("Phone edit");
    await title.blur();
    await menuButton.tap();
    await page
      .getByRole("menuitem", { name: "Undo change to Invoice title" })
      .tap();

    // The menu stays open, and focus stays in it rather than raising the
    // keyboard in the field behind it.
    await expect(title).toHaveValue("Invoice");
    await expect(redo).toBeEnabled();
    await expect(title).not.toBeFocused();

    await redo.tap();

    await expect(title).toHaveValue("Phone edit");
    await expect(redo).toBeDisabled();

    await page
      .getByRole("menuitem", { name: "Duplicate", exact: true })
      .waitFor();
    await page.keyboard.press("Escape");
    await expect(undo).toBeHidden();
  });

  test("the invoice's name sits beside the back button", async ({ page }) => {
    await gotoEditorSettled(page);

    const back = await page
      .locator("header")
      .getByRole("button", { name: "Documents" })
      .boundingBox();
    const name = await page
      .getByRole("textbox", { name: "Invoice name" })
      .boundingBox();

    expect(back).not.toBeNull();
    expect(name).not.toBeNull();
    expect((name?.x ?? 0) - ((back?.x ?? 0) + (back?.width ?? 0))).toBeLessThan(
      12
    );
  });
});
