// A canvas keeps colours multiplied by their alpha, so the fainter a pixel,
// the rougher the colour read back. From the first of these a colour is true
// enough to copy to its neighbours; below the second it's as good as noise,
// and filled in like a clear pixel's.
const MIN_SOURCE_ALPHA = 64;
const MIN_COLOUR_ALPHA = 8;

/**
 * Gives every see-through pixel (RGBA, row by row) the colour of a visible
 * one near it, in place, and leaves its alpha alone. Answers whether the
 * image has any transparency. A PDF keeps an image's colours and its alpha
 * as two pictures, which a viewer shrinks one at a time, so the colour hidden
 * under the transparent part, usually black, shows as a dark line along the
 * edge of a logo.
 */
export function fillTransparentPixels(
  pixels: Uint8ClampedArray,
  width: number,
  height: number
) {
  // For each pixel, the one whose colour it takes: itself, or the nearest
  // visible one found so far.
  const sources = new Int32Array(width * height).fill(-1);
  let hasTransparency = false;

  for (let i = 0; i < sources.length; i++) {
    const alpha = pixels[i * 4 + 3];

    if (alpha < 255) hasTransparency = true;
    if (alpha >= MIN_SOURCE_ALPHA) sources[i] = i;
  }

  if (!hasTransparency) return false;

  function getDistance(source: number, column: number, row: number) {
    const across = (source % width) - column;
    const down = Math.floor(source / width) - row;

    return across * across + down * down;
  }

  // Takes a neighbour's source when it's nearer than the pixel's own.
  function visit(column: number, row: number, across: number, down: number) {
    const besideColumn = column + across;
    const besideRow = row + down;

    if (besideColumn < 0 || besideColumn >= width) return;
    if (besideRow < 0 || besideRow >= height) return;

    const index = row * width + column;
    const source = sources[index];
    const candidate = sources[besideRow * width + besideColumn];

    if (source === index || candidate < 0 || candidate === source) return;

    if (
      source < 0 ||
      getDistance(candidate, column, row) < getDistance(source, column, row)
    ) {
      sources[index] = candidate;
    }
  }

  // Down the image and back up, each row swept both ways, which carries every
  // visible pixel's colour out to the pixels nearest it.
  for (const down of [-1, 1]) {
    for (let step = 0; step < height; step++) {
      const row = down < 0 ? step : height - 1 - step;

      for (let column = 0; column < width; column++) {
        visit(column, row, -1, 0);
        visit(column, row, -1, down);
        visit(column, row, 0, down);
        visit(column, row, 1, down);
      }

      for (let column = width - 1; column >= 0; column--) {
        visit(column, row, 1, 0);
      }
    }
  }

  for (let i = 0; i < sources.length; i++) {
    const source = sources[i];

    if (source < 0 || pixels[i * 4 + 3] >= MIN_COLOUR_ALPHA) continue;

    pixels.copyWithin(i * 4, source * 4, source * 4 + 3);
  }

  return true;
}

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;

  for (const byte of bytes) {
    crc ^= byte;

    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }

  return (crc ^ 0xffffffff) >>> 0;
}

function createPngChunk(type: string, data: Uint8Array) {
  const chunk = new Uint8Array(data.length + 12);
  const view = new DataView(chunk.buffer);

  view.setUint32(0, data.length);
  chunk.set(new TextEncoder().encode(type), 4);
  chunk.set(data, 8);
  view.setUint32(data.length + 8, crc32(chunk.subarray(4, data.length + 8)));

  return chunk;
}

/**
 * RGBA pixels as a PNG. A canvas can't write this one: it forgets the colour
 * of a pixel that's fully transparent and encodes it as black.
 */
export async function encodePng(
  pixels: Uint8ClampedArray,
  width: number,
  height: number
): Promise<Blob> {
  const header = new Uint8Array(13);
  const headerView = new DataView(header.buffer);

  headerView.setUint32(0, width);
  headerView.setUint32(4, height);
  // 8 bits a channel, RGBA.
  header.set([8, 6], 8);

  // Each row starts with the filter it uses: 0, none.
  const rowLength = width * 4;
  const rows = new Uint8Array((rowLength + 1) * height);

  for (let row = 0; row < height; row++) {
    rows.set(
      pixels.subarray(row * rowLength, (row + 1) * rowLength),
      row * (rowLength + 1) + 1
    );
  }

  const compressed = new Blob([rows])
    .stream()
    .pipeThrough(new CompressionStream("deflate"));
  const data = new Uint8Array(await new Response(compressed).arrayBuffer());

  return new Blob(
    [
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      createPngChunk("IHDR", header),
      createPngChunk("IDAT", data),
      createPngChunk("IEND", new Uint8Array())
    ],
    { type: "image/png" }
  );
}
