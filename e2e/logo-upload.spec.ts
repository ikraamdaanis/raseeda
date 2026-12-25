import type { Page } from "@playwright/test";
import { constants, inflateSync } from "node:zlib";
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

// A red and blue picture, twice as wide as it is tall (60 by 30 unless
// told), drawn and encoded by the browser: red on the left, blue on the
// right.
async function encodePicture(page: Page, type: string, height = 30) {
  const bytes = await page.evaluate(
    async ({ imageType, side }) => {
      const canvas = document.createElement("canvas");

      canvas.width = side * 2;
      canvas.height = side;

      const context = canvas.getContext("2d");

      if (!context) throw new Error("The browser has no canvas");

      context.fillStyle = "#ff0000";
      context.fillRect(0, 0, side, side);
      context.fillStyle = "#0000ff";
      context.fillRect(side, 0, side, side);

      const blob = await new Promise<Blob | null>(resolve =>
        canvas.toBlob(resolve, imageType, 1)
      );

      if (!blob || blob.type !== imageType) {
        throw new Error(`The browser can't encode ${imageType}`);
      }

      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    },
    { imageType: type, side: height }
  );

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

// The JPEG with an Exif segment put in after its opening marker, saying how
// a viewer should turn it.
function withExifOrientation(jpeg: Buffer, orientation: number) {
  const exif = Buffer.from([
    ...Buffer.from("Exif\0\0MM\0*", "latin1"),
    ...[0, 0, 0, 8],
    ...[0, 1],
    ...[0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0],
    ...[0, 0, 0, 0]
  ]);
  const segment = Buffer.from([0xff, 0xe1, 0, exif.length + 2, ...exif]);

  return Buffer.concat([jpeg.subarray(0, 2), segment, jpeg.subarray(2)]);
}

// The one JPEG the PDF holds, as the browser draws its stored pixels: its
// size, and whether each end is more red or more blue.
async function readPrintedJpeg(page: Page, pdf: Buffer) {
  const start = pdf.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
  const end = pdf.lastIndexOf(Buffer.from([0xff, 0xd9]));

  if (start < 0 || end < start) throw new Error("The PDF holds no JPEG");

  // An Exif segment the PDF's copy still has is left out, so the browser
  // draws the pixels as react-pdf does: as they're stored.
  const stored = pdf.subarray(start, end + 2);
  const hasExif = stored[2] === 0xff && stored[3] === 0xe1;
  const pixels = hasExif
    ? Buffer.concat([
        stored.subarray(0, 2),
        stored.subarray(4 + stored.readUInt16BE(4))
      ])
    : stored;

  return page.evaluate(async bytes => {
    const bitmap = await createImageBitmap(
      new Blob([new Uint8Array(bytes)], { type: "image/jpeg" })
    );
    const canvas = document.createElement("canvas");

    canvas.width = bitmap.width;
    canvas.height = bitmap.height;

    const context = canvas.getContext("2d");

    if (!context) throw new Error("The browser has no canvas");

    context.drawImage(bitmap, 0, 0);

    function colourAt(x: number, y: number) {
      const [red, , blue] = context?.getImageData(x, y, 1, 1).data ?? [];

      return red > blue ? "red" : "blue";
    }

    const { width, height } = bitmap;

    return {
      width,
      height,
      topLeft: colourAt(5, 5),
      bottomRight: colourAt(width - 5, height - 5)
    };
  }, Array.from(pixels));
}

// react-pdf draws a JPEG's pixels as they're stored and reads the turn only
// to size its box, so a photo a phone stored sideways printed squeezed, and
// one stored upside down printed upside down (issue #294). The picture is
// stored red then blue, left to right.
for (const { orientation, printed } of [
  {
    orientation: 6,
    printed: { width: 30, height: 60, topLeft: "red", bottomRight: "blue" }
  },
  {
    orientation: 3,
    printed: { width: 60, height: 30, topLeft: "blue", bottomRight: "red" }
  },
  {
    orientation: 8,
    printed: { width: 30, height: 60, topLeft: "blue", bottomRight: "red" }
  },
  {
    orientation: 1,
    printed: { width: 60, height: 30, topLeft: "red", bottomRight: "blue" }
  }
]) {
  test(`prints a JPEG logo with Exif orientation ${orientation} upright`, async ({
    page
  }) => {
    await gotoEditorReady(page);

    const jpeg = await encodePicture(page, "image/jpeg");

    await page.locator('input[type="file"]').setInputFiles({
      name: "photo.jpg",
      mimeType: "image/jpeg",
      buffer: withExifOrientation(jpeg, orientation)
    });
    await expect(page.getByRole("img", { name: "Invoice logo" })).toBeVisible();

    expect(await readPrintedJpeg(page, await getPdf(page))).toEqual(printed);
  });
}

// A phone's photo is tens of megapixels, more than a phone's browser gives a
// canvas, which then encodes as a blank picture. Print needs far fewer: the
// picture is drawn no larger than 2048 pixels on its longer side.
test("prints a large sideways photo upright, at a size print needs", async ({
  page
}) => {
  await gotoEditorReady(page);

  const jpeg = await encodePicture(page, "image/jpeg", 2500);

  await page.locator('input[type="file"]').setInputFiles({
    name: "photo.jpg",
    mimeType: "image/jpeg",
    buffer: withExifOrientation(jpeg, 6)
  });
  await expect(page.getByRole("img", { name: "Invoice logo" })).toBeVisible();

  expect(await readPrintedJpeg(page, await getPdf(page))).toEqual({
    width: 1024,
    height: 2048,
    topLeft: "red",
    bottomRight: "blue"
  });
});

// A browser out of canvas memory hands back no context. Nothing can be drawn
// then, so the photo prints as it's stored rather than as a black box.
test("prints a photo as stored when the browser gives no canvas", async ({
  page
}) => {
  await gotoEditorReady(page);

  const jpeg = await encodePicture(page, "image/jpeg");

  await page.locator('input[type="file"]').setInputFiles({
    name: "photo.jpg",
    mimeType: "image/jpeg",
    buffer: withExifOrientation(jpeg, 6)
  });
  await expect(page.getByRole("img", { name: "Invoice logo" })).toBeVisible();

  const pdf = await page.evaluate(async () => {
    const getContext = Reflect.get(HTMLCanvasElement.prototype, "getContext");

    Reflect.set(HTMLCanvasElement.prototype, "getContext", () => null);

    try {
      const api = Reflect.get(window, "raseeda");
      const blob: Blob = await api.getPdf();

      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    } finally {
      Reflect.set(HTMLCanvasElement.prototype, "getContext", getContext);
    }
  });

  expect(await readPrintedJpeg(page, Buffer.from(pdf))).toEqual({
    width: 60,
    height: 30,
    topLeft: "red",
    bottomRight: "blue"
  });
});

// raseeda put a colour of its own behind the logo, peach in the PDF and grey
// in the editor, which showed through a logo's transparent corners. And the
// black that a PNG keeps under its transparent pixels printed as a dark line
// along the logo's edge.
test("prints nothing of its own around a logo with transparent corners", async ({
  page
}) => {
  await gotoEditorReady(page);

  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");

    canvas.width = 1024;
    canvas.height = 1024;

    const context = canvas.getContext("2d");

    if (!context) throw new Error("The browser has no canvas");

    context.fillStyle = "#faf8f3";
    context.arc(512, 512, 512, 0, Math.PI * 2);
    context.fill();

    const blob = await new Promise<Blob | null>(resolve =>
      canvas.toBlob(resolve, "image/png")
    );

    if (!blob) throw new Error("The browser can't encode a PNG");

    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });

  await page.locator('input[type="file"]').setInputFiles({
    name: "logo.png",
    mimeType: "image/png",
    buffer: Buffer.from(bytes)
  });
  await expect(page.getByRole("img", { name: "Invoice logo" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Change logo" })).toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)"
  );

  const pdf = await getPdf(page);

  // The logo is the first image, its colours apart from its alpha.
  const image = pdf
    .toString("latin1")
    .match(/\/Subtype \/Image[^]*?\/ColorSpace \/DeviceRGB[^]*?stream\r?\n/);

  if (image?.index === undefined) throw new Error("The PDF holds no logo");

  const colours = inflateSync(pdf.subarray(image.index + image[0].length), {
    finishFlush: constants.Z_SYNC_FLUSH
  });

  // The corner is transparent, and holds the logo's own colour, not black, to
  // within a canvas's rounding.
  for (const [index, value] of [0xfa, 0xf8, 0xf3].entries()) {
    expect(Math.abs(colours[index] - value)).toBeLessThanOrEqual(3);
  }
});
