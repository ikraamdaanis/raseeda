import { getImageBlob } from "~/db";
import type { Invoice } from "~/types";
import { readJpegOrientation, sniffImageFormat } from "~/utils/image-format";
import { isDirectImageUrl } from "~/utils/is-direct-image-url";
import { encodePng, fillTransparentPixels } from "~/utils/transparent-image";

// A re-encoded photo's quality: high enough that a logo's edges stay clean.
const JPEG_QUALITY = 0.92;

// Enough of a file to tell its format and, for a JPEG, read the orientation
// in its Exif segment, which comes before the picture.
const HEAD_LENGTH = 256 * 1024;

// react-pdf can only decode PNG and JPEG. Any other image format the uploader
// accepts (WebP, GIF, ...) is silently dropped from the PDF, so it's
// re-encoded as PNG first, which keeps its transparency. The format is read
// from the image's bytes: its type is only what its file name claimed.
// react-pdf also draws a JPEG's pixels as they're stored, so a photo a phone
// stored sideways (issue #294) is drawn again the way the browser shows it.
// A PNG with transparency is encoded again with the colour hidden under it
// filled in, or a dark line prints along its edge.
async function toPdfSafeImageBlob(blob: Blob): Promise<Blob> {
  const head = new Uint8Array(await blob.slice(0, HEAD_LENGTH).arrayBuffer());
  const format = sniffImageFormat(head);

  if (format === "jpeg" && readJpegOrientation(head) === 1) return blob;

  try {
    return format === "jpeg"
      ? await encodeJpeg(blob)
      : await encodeFilledPng(blob, format === "png");
  } catch {
    // What the browser can't draw prints as no image, as it shows in the
    // editor, rather than failing the whole PDF.
    return blob;
  }
}

// The longest side of a re-encoded image, in pixels. The logo prints 96pt
// square, cropped to fill it, and the signature in a box 5cm wide: at 300
// dots to the inch that is 400 pixels for the logo's shorter side and 591
// for the signature's width, so this keeps a logo five times as wide as it
// is tall sharp in print. It also keeps the canvas (4.2 megapixels at most)
// well inside what a phone allows: iOS Safari gives a blank canvas past 16.7
// megapixels, which a phone's own photos exceed.
const MAX_IMAGE_SIDE = 2048;

// Whether the canvas gives back the pixels drawn on it. A browser that
// resists fingerprinting can answer with noise, which must not be printed.
function canReadPixels(context: CanvasRenderingContext2D) {
  context.fillStyle = "#336699";
  context.fillRect(0, 0, 1, 1);

  const pixel = context.getImageData(0, 0, 1, 1).data;

  context.clearRect(0, 0, 1, 1);

  return [0x33, 0x66, 0x99, 0xff].every(
    (value, index) => Math.abs(pixel[index] - value) <= 2
  );
}

// The image as the browser draws it, no larger than print needs. It's decoded
// as an <img>, which browsers have long turned by its Exif orientation (CSS
// `image-orientation: from-image`, the default) and draw that way on a canvas.
// createImageBitmap's turning of a blob is newer (its `from-image` came in
// Safari 16 and Firefox 111) and Safari 15 got it wrong.
async function drawImage(blob: Blob) {
  const url = URL.createObjectURL(blob);

  try {
    const image = new Image();

    image.src = url;
    await image.decode();

    const longestSide = Math.max(image.naturalWidth, image.naturalHeight);

    if (longestSide === 0) throw new Error("The image has no size");

    const scale = Math.min(1, MAX_IMAGE_SIDE / longestSide);
    const canvas = document.createElement("canvas");

    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));

    const context = canvas.getContext("2d");

    // With no context nothing is drawn, and the canvas would encode as a
    // blank picture.
    if (!context) throw new Error("The browser gave no canvas to draw on");

    const isReadable = canReadPixels(context);

    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    return { canvas, context, isReadable };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function encodeCanvas(canvas: HTMLCanvasElement, type: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      encoded => {
        if (encoded) {
          resolve(encoded);
        } else {
          reject(new Error("Failed to convert the image"));
        }
      },
      type,
      JPEG_QUALITY
    );
  });
}

async function encodeJpeg(blob: Blob) {
  const { canvas } = await drawImage(blob);

  return encodeCanvas(canvas, "image/jpeg");
}

// The image as a PNG with the colour under its transparent pixels filled in.
// One with no transparency to fill, or that can't be filled here, is the PNG
// it already was, or the canvas's own encoding of another format.
async function encodeFilledPng(blob: Blob, isPng: boolean) {
  const { canvas, context, isReadable } = await drawImage(blob);
  const { width, height } = canvas;

  // CompressionStream came in Safari 16.4 and Firefox 113.
  if (isReadable && typeof CompressionStream !== "undefined") {
    const { data } = context.getImageData(0, 0, width, height);

    if (fillTransparentPixels(data, width, height)) {
      return encodePng(data, width, height);
    }
  }

  return isPng ? blob : encodeCanvas(canvas, "image/png");
}

// The PDF engine is most of the editor's code, so it stays out of the
// editor's first load. It is fetched once the editor is idle (so a PDF can
// still be made after going offline), or sooner when the button is hovered
// or focused; a click awaits whichever request is already under way.
function loadPdfBuilder() {
  return import("~/components/pdf/build-invoice-pdf");
}

export function prefetchPdfBuilder() {
  loadPdfBuilder().catch(() => {
    // A click tries again and reports the failure.
  });
}

// An image the invoice names (an id in IndexedDB, or a blob: or data: URL) as
// a URL react-pdf can read, and whether it was minted here to be released.
async function resolvePdfImage(
  image: string
): Promise<{ url: string; isOwned: boolean }> {
  if (isDirectImageUrl(image)) return { url: image, isOwned: false };
  if (!image) return { url: "", isOwned: false };

  const blob = await getImageBlob(image);

  if (!blob) return { url: "", isOwned: false };

  return {
    url: URL.createObjectURL(await toPdfSafeImageBlob(blob)),
    isOwned: true
  };
}

// Builds an invoice's PDF. The logo and signature are read from IndexedDB
// here rather than taken from the reactive image loader, which can still be
// an empty string right after opening a saved invoice.
export async function buildPdf(invoice: Invoice): Promise<Blob> {
  const images: { url: string; isOwned: boolean }[] = [];

  try {
    const logo = await resolvePdfImage(invoice.image);

    images.push(logo);

    const signature = await resolvePdfImage(invoice.signature.image);

    images.push(signature);

    const { buildInvoicePdfBlob } = await loadPdfBuilder();

    return await buildInvoicePdfBlob({
      ...invoice,
      image: logo.url,
      signature: { ...invoice.signature, image: signature.url }
    });
  } finally {
    // toBlob() has already embedded the images, so the source URLs we minted
    // for them can be released regardless of success.
    for (const image of images) {
      if (image.isOwned) URL.revokeObjectURL(image.url);
    }
  }
}
