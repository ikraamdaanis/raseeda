import type { Page } from "@playwright/test";
import { test as base, expect } from "@playwright/test";
import {
  DB_NAME,
  clickFileMenuItem,
  gotoEditorReady,
  nameInvoice
} from "./helpers";

// Deletes the whole IndexedDB database from the page's origin. Each Playwright
// test already gets a fresh BrowserContext (so IDB starts empty), but this is
// the escape hatch for the rare intra-test reset.
async function resetDb(page: Page) {
  await page.evaluate(async databaseName => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase(databaseName);

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
      request.onblocked = () => resolve();
    });
  }, DB_NAME);
}

// Drives the editor UI to create an invoice and name it. UI-driven seeding is
// the most realistic and avoids coupling to the stored record shape.
async function seedInvoice(
  page: Page,
  overrides: { name: string; title?: string }
) {
  await gotoEditorReady(page, overrides.title ?? "Seeded invoice");
  await nameInvoice(page, overrides.name);
}

// Drives the editor UI to save the current invoice as a template.
async function seedTemplate(page: Page, overrides: { name: string }) {
  await clickFileMenuItem(page, "Save As Template");

  const dialog = page.getByRole("dialog", { name: "Save as Template" });

  await dialog.getByPlaceholder("Enter template name").fill(overrides.name);
  await dialog.getByRole("button", { name: "Create Template" }).click();
  await expect(dialog).toBeHidden();
}

export const test = base.extend<{
  // Whether the editor opens with both side panels, as on a wide screen. The
  // default window is a laptop's, where a first visit leaves the documents
  // panel closed.
  opensBothPanels: boolean;
  resetDb: () => Promise<void>;
  seedInvoice: (overrides: { name: string; title?: string }) => Promise<void>;
  seedTemplate: (overrides: { name: string }) => Promise<void>;
}>({
  opensBothPanels: [true, { option: true }],
  context: async ({ context, opensBothPanels }, use) => {
    if (opensBothPanels) {
      await context.addInitScript(() => {
        if (localStorage.getItem("editor-panels") === null) {
          localStorage.setItem(
            "editor-panels",
            JSON.stringify({ left: true, right: true })
          );
        }
      });
    }

    await use(context);
  },
  resetDb: async ({ page }, use) => {
    await use(() => resetDb(page));
  },
  seedInvoice: async ({ page }, use) => {
    await use(overrides => seedInvoice(page, overrides));
  },
  seedTemplate: async ({ page }, use) => {
    await use(overrides => seedTemplate(page, overrides));
  }
});

export { expect };
