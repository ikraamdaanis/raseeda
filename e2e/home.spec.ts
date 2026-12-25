import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { gotoEditorSettled, nameInvoice, savedContains } from "./helpers";

// Group A: home / landing page.

function headerCta(page: Page) {
  return page
    .getByRole("banner")
    .getByRole("link", { name: "Open the editor", exact: true });
}

function heroCta(page: Page) {
  return page
    .getByRole("main")
    .getByRole("link", { name: "Create invoice", exact: true })
    .first();
}

test("home renders the hero and header CTAs", async ({ page }) => {
  await page.goto("/");

  await expect(heroCta(page)).toBeVisible();
  await expect(headerCta(page)).toBeVisible();
});

test("the header CTA navigates to the editor", async ({ page }) => {
  await page.goto("/");

  await headerCta(page).click();
  await expect(page).toHaveURL("/create");
});

test("the hero CTA navigates to the editor", async ({ page }) => {
  await page.goto("/");

  await heroCta(page).click();
  await expect(page).toHaveURL("/create");
});

test("in-page anchor links scroll to their sections", async ({ page }) => {
  await page.goto("/");

  const nav = page.getByRole("navigation");

  await nav.getByRole("link", { name: "Features" }).click();
  await expect(page.locator("#features")).toBeInViewport();

  await nav.getByRole("link", { name: "Questions" }).click();
  await expect(page.locator("#questions")).toBeInViewport();

  await nav.getByRole("link", { name: "Compare" }).click();
  await expect(page.locator("#compare")).toBeInViewport();
});

test("the header CTA is a single link, not a nested button [R]", async ({
  page
}) => {
  await page.goto("/");

  // Guards the <a><button> nesting from the audit: the CTA renders as one link
  // (one tab stop), with no nested button element.
  const cta = headerCta(page);

  await expect(cta).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Open the editor", exact: true })
  ).toHaveCount(0);

  await cta.focus();
  await expect(cta).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/create");
});

for (const open of ["documents", "invoices"]) {
  test(`the open=${open} hand-off opens the saved-document list`, async ({
    page
  }) => {
    await gotoEditorSettled(page);
    await nameInvoice(page, "Returning client");

    await page.goto(`/create?open=${open}`);

    await expect(
      page
        .getByRole("complementary", { name: "Documents" })
        .getByRole("searchbox", { name: "Search documents" })
    ).toBeFocused();
    await expect(page).toHaveURL("/create");
  });
}

test("the site footer links to the saved-document list", async ({ page }) => {
  await page.goto("/");

  await expect(
    page.getByRole("contentinfo").getByRole("link", { name: "Your invoices" })
  ).toHaveAttribute("href", "/create?open=documents");
});

test("a font hand-off never restyles work in progress", async ({ page }) => {
  await gotoEditorSettled(page);
  await page.getByLabel("Invoice title").fill("Half-finished invoice");
  await expect
    .poll(() => savedContains(page, "Half-finished invoice"))
    .toBe(true);

  await page.goto("/create?font=lora");

  await expect(page.getByLabel("Invoice title")).toHaveValue(
    "Half-finished invoice"
  );
  await expect(page.locator(".bg-paper").first()).not.toHaveCSS(
    "font-family",
    /Lora/
  );
});

test("a template starts a fresh invoice in its font", async ({ page }) => {
  await page.goto("/invoice-template");

  await page
    .getByRole("main")
    .getByRole("link", { name: "Start in Lora", exact: true })
    .click();

  await expect(page).toHaveURL("/create");
  await expect(page.locator(".bg-paper").first()).toHaveCSS(
    "font-family",
    /Lora/
  );
});

test("a template starts a new invoice beside work in progress", async ({
  page
}) => {
  await gotoEditorSettled(page);
  await page.getByLabel("Invoice title").fill("Half-finished invoice");
  await expect
    .poll(() => savedContains(page, "Half-finished invoice"))
    .toBe(true);

  await page.goto("/invoice-template");
  await page
    .getByRole("main")
    .getByRole("link", { name: "Start in Lora", exact: true })
    .click();

  await expect(page).toHaveURL("/create");
  await expect(page.locator(".bg-paper").first()).toHaveCSS(
    "font-family",
    /Lora/
  );
  await expect(page.getByLabel("Invoice title")).not.toHaveValue(
    "Half-finished invoice"
  );
  expect(await savedContains(page, "Half-finished invoice")).toBe(true);
});

test("the footer links to the template gallery", async ({ page }) => {
  await page.goto("/");

  await page
    .getByRole("contentinfo")
    .getByRole("link", { name: "Invoice templates", exact: true })
    .click();

  await expect(page).toHaveURL("/invoice-template");
  await expect(
    page.getByRole("heading", { name: "Free invoice templates", level: 1 })
  ).toBeVisible();
});

test("the homepage makes no requests to other websites", async ({ page }) => {
  const requested: string[] = [];

  page.on("request", request => requested.push(request.url()));

  await page.goto("/");
  await page
    .getByRole("heading", { name: "Your next invoice starts here." })
    .scrollIntoViewIfNeeded();
  await page.waitForLoadState("networkidle");

  const homeOrigin = new URL(page.url()).origin;
  const elsewhere = requested.filter(requestUrl => {
    const url = new URL(requestUrl);

    return url.protocol.startsWith("http") && url.origin !== homeOrigin;
  });

  expect(requested.length).toBeGreaterThan(0);
  expect(elsewhere).toEqual([]);
});

test("the header offers Create invoice once the hero scrolls away", async ({
  page
}) => {
  await page.goto("/");

  const banner = page.getByRole("banner");
  const headerPill = banner.getByRole("link", {
    name: "Create invoice",
    exact: true
  });

  await expect(headerPill).toHaveCount(0);

  await page.locator("#privacy").scrollIntoViewIfNeeded();
  await expect(headerPill).toBeVisible();
  await expect(banner).toBeInViewport();

  await headerPill.click();
  await expect(page).toHaveURL("/create");
});

// The picture is drawn by hand (components/home/editor-preview.tsx), so it
// falls behind when the editor's inspector changes.
test("the hero's picture shows the inspector as the editor has it", async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await gotoEditorSettled(page);

  // The rows the hero's frame has room for, then the ones under its foot.
  const shownRows = [
    "Layout",
    "Classic",
    "Ledger",
    "Columns",
    "Band",
    "Strip",
    "Card",
    "Font",
    "Weight",
    "Text size",
    "Colours",
    "Accent",
    "Text",
    "Type",
    "Language"
  ];
  const rows = [
    ...shownRows,
    "Date format",
    "Number format",
    "Symbol",
    "Paper"
  ];
  const inspector = page.getByRole("complementary", { name: "Inspector" });

  for (const row of rows) {
    await expect(
      inspector.getByText(row, { exact: true }).first()
    ).toBeVisible();
  }

  await page.goto("/");

  const picture = page.locator("[data-editor-chrome]").first();

  // Inside everything that crops the picture, not just in the document: the
  // frame cuts the window off at its foot.
  for (const row of shownRows) {
    const text = picture.getByText(row, { exact: true }).first();

    await expect(text).toBeVisible();
    expect(
      await text.evaluate(element => {
        const rect = element.getBoundingClientRect();

        for (
          let parent = element.parentElement;
          parent;
          parent = parent.parentElement
        ) {
          const style = getComputedStyle(parent);
          const crop = parent.getBoundingClientRect();

          if (style.overflowY !== "visible" && rect.bottom > crop.bottom) {
            return false;
          }

          if (style.overflowX !== "visible" && rect.right > crop.right) {
            return false;
          }
        }

        return true;
      }),
      `"${row}" is inside the hero's frame`
    ).toBe(true);
  }

  // Nothing is drawn that the frame would cut through.
  await expect(picture.getByText("Date format", { exact: true })).toHaveCount(
    0
  );

  // The chosen font alone, on its dropdown, not every font in a grid.
  await expect(
    picture.getByText("Schibsted Grotesk", { exact: true })
  ).toHaveCount(1);
  await expect(picture.getByText("IBM Plex Mono", { exact: true })).toHaveCount(
    0
  );
});
