import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { gotoEditorReady } from "./helpers";

// Group J: logo upload through the real Dropzone. setInputFiles runs the same
// accept/size validation the drop handler uses.

// A 1x1 transparent PNG.
const PNG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC",
  "base64"
);

function pngFile(name = "logo.png") {
  return { name, mimeType: "image/png", buffer: PNG_BYTES };
}

test("uploads a PNG and shows it in the preview", async ({ page }) => {
  await gotoEditorReady(page);

  await page.locator('input[type="file"]').setInputFiles(pngFile());

  await expect(page.getByRole("img", { name: "Invoice logo" })).toBeVisible();
});

test("rejects a non-image file with the unsupported-type message", async ({
  page
}) => {
  await gotoEditorReady(page);

  await page.locator('input[type="file"]').setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("just some text")
  });

  await expect(page.getByText(/isn't a supported image/)).toBeVisible();
  await expect(page.getByRole("img", { name: "Invoice logo" })).toHaveCount(0);
});

test("rejects an image over 5MB with the size message [R]", async ({
  page
}) => {
  await gotoEditorReady(page);

  await page.locator('input[type="file"]').setInputFiles({
    name: "huge.png",
    mimeType: "image/png",
    buffer: Buffer.alloc(5 * 1024 * 1024 + 1)
  });

  await expect(page.getByText(/too large/)).toBeVisible();
  await expect(page.getByRole("img", { name: "Invoice logo" })).toHaveCount(0);
});

test("uploads the valid image when a stray non-image is included [R]", async ({
  page
}) => {
  await gotoEditorReady(page);

  await page
    .locator('input[type="file"]')
    .setInputFiles([
      pngFile("valid.png"),
      { name: "stray.txt", mimeType: "text/plain", buffer: Buffer.from("x") }
    ]);

  await expect(page.getByRole("img", { name: "Invoice logo" })).toBeVisible();
});

test("removing the logo clears it from the preview", async ({ page }) => {
  await gotoEditorReady(page);

  await page.locator('input[type="file"]').setInputFiles(pngFile());
  await expect(page.getByRole("img", { name: "Invoice logo" })).toBeVisible();

  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("img", { name: "Invoice logo" })).toHaveCount(0);
});

// A red and blue picture, 60 by 30, drawn and encoded by the browser: red
// on the left, blue on the right.
async function encodePicture(page: Page, type: string) {
  const bytes = await page.evaluate(async imageType => {
    const canvas = document.createElement("canvas");

    canvas.width = 60;
    canvas.height = 30;

    const context = canvas.getContext("2d");

    if (!context) throw new Error("The browser has no canvas");

    context.fillStyle = "#ff0000";
    context.fillRect(0, 0, 30, 30);
    context.fillStyle = "#0000ff";
    context.fillRect(30, 0, 30, 30);

    const blob = await new Promise<Blob | null>(resolve =>
      canvas.toBlob(resolve, imageType, 1)
    );

    if (!blob || blob.type !== imageType) {
      throw new Error(`The browser can't encode ${imageType}`);
    }

    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  }, type);

  return Buffer.from(bytes);
}

// The open invoice's PDF, as the Download button builds it.
async function getPdf(page: Page) {
  const bytes = await page.evaluate(async () => {
    const api = Reflect.get(window, "raseeda");
    const pdf: Blob = await api.getPdf();

    return Array.from(new Uint8Array(await pdf.arrayBuffer()));
  });

  return Buffer.from(bytes);
}

// The sizes of the images the PDF holds, as its image objects give them. A
// picture with transparency is two objects of one size.
function imageSizesOf(pdf: Buffer) {
  const sizes = Array.from(
    pdf
      .toString("latin1")
      .matchAll(
        /\/Subtype \/Image(?=[^>]*\/Width (\d+))(?=[^>]*\/Height (\d+))/g
      ),
    match => `${match[1]} x ${match[2]}`
  );

  return Array.from(new Set(sizes));
}

// A file's type is read from its name, so the PDF builder took a WebP named
// logo.png for a PNG and handed react-pdf bytes it can't read: the editor
// showed the logo and the PDF had none (issue #297).
for (const [name, mimeType] of [
  ["logo.png", "image/png"],
  ["logo.jpg", "image/jpeg"]
]) {
  test(`prints a WebP logo that was named ${name}`, async ({ page }) => {
    await gotoEditorReady(page);

    const buffer = await encodePicture(page, "image/webp");

    await page
      .locator('input[type="file"]')
      .setInputFiles({ name, mimeType, buffer });
    await expect(page.getByRole("img", { name: "Invoice logo" })).toBeVisible();

    expect(imageSizesOf(await getPdf(page))).toEqual(["60 x 30"]);
  });
}
