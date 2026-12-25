const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];

function startsWith(bytes: Uint8Array, signature: number[]) {
  return signature.every((byte, index) => bytes[index] === byte);
}

// What an image's first bytes say it is. A file's type comes from its name,
// so a WebP saved as logo.png says it's a PNG (issue #297); its bytes don't.
export function sniffImageFormat(bytes: Uint8Array) {
  if (startsWith(bytes, PNG_SIGNATURE)) return "png";
  if (startsWith(bytes, JPEG_SIGNATURE)) return "jpeg";

  return "other";
}

const APP1_MARKER = 0xe1;
const START_OF_SCAN_MARKER = 0xda;
const EXIF_HEADER = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00];
const ORIENTATION_TAG = 0x0112;

// The EXIF orientation of a JPEG, 1 to 8, from the bytes at its start: how a
// viewer turns or mirrors the stored pixels to show it upright. A phone held
// upright stores its photo sideways and says 6. 1, which is also the answer
// for a JPEG that doesn't say, means the pixels are stored as they're shown.
export function readJpegOrientation(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;

  // Each segment is a marker (0xFF and its kind) and a length that counts
  // itself. The orientation is in the Exif segment, ahead of the picture.
  while (offset + 4 <= view.byteLength && view.getUint8(offset) === 0xff) {
    // Any number of 0xFF fill bytes may come before a marker's kind.
    if (view.getUint8(offset + 1) === 0xff) {
      offset += 1;

      continue;
    }

    const marker = view.getUint8(offset + 1);
    const length = view.getUint16(offset + 2);
    const start = offset + 4;

    if (marker === START_OF_SCAN_MARKER) return 1;

    if (
      marker === APP1_MARKER &&
      EXIF_HEADER.every((byte, index) => bytes[start + index] === byte)
    ) {
      return readTiffOrientation(view, start + EXIF_HEADER.length);
    }

    offset += 2 + length;
  }

  return 1;
}

// Exif is a TIFF file: a byte order, then a directory of 12-byte entries.
function readTiffOrientation(view: DataView, tiffStart: number) {
  if (tiffStart + 8 > view.byteLength) return 1;

  const isLittleEndian = view.getUint16(tiffStart) === 0x4949;
  const directory = tiffStart + view.getUint32(tiffStart + 4, isLittleEndian);

  if (directory + 2 > view.byteLength) return 1;

  const entryCount = view.getUint16(directory, isLittleEndian);

  for (let i = 0; i < entryCount; i++) {
    const entry = directory + 2 + i * 12;

    if (entry + 12 > view.byteLength) return 1;
    if (view.getUint16(entry, isLittleEndian) !== ORIENTATION_TAG) continue;

    const orientation = view.getUint16(entry + 8, isLittleEndian);

    return orientation >= 1 && orientation <= 8 ? orientation : 1;
  }

  return 1;
}
