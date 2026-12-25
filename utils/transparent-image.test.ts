import { Buffer } from "node:buffer";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { encodePng, fillTransparentPixels } from "~/utils/transparent-image";

const RED = [200, 10, 20, 255];
const BLUE = [10, 20, 200, 255];
const CLEAR = [0, 0, 0, 0];

function toPixels(...pixels: number[][]) {
  return new Uint8ClampedArray(pixels.flat());
}

describe("fillTransparentPixels", () => {
  it("gives clear pixels the nearest visible colour and keeps their alpha", () => {
    const pixels = toPixels(CLEAR, RED, CLEAR, CLEAR, BLUE, CLEAR);

    expect(fillTransparentPixels(pixels, 6, 1)).toBe(true);
    expect(pixels).toEqual(
      toPixels(
        [200, 10, 20, 0],
        RED,
        [200, 10, 20, 0],
        [10, 20, 200, 0],
        BLUE,
        [10, 20, 200, 0]
      )
    );
  });

  it("fills the rows above, between and below the visible ones", () => {
    const pixels = toPixels(CLEAR, RED, CLEAR, CLEAR, BLUE, CLEAR);

    fillTransparentPixels(pixels, 1, 6);

    expect(pixels).toEqual(
      toPixels(
        [200, 10, 20, 0],
        RED,
        [200, 10, 20, 0],
        [10, 20, 200, 0],
        BLUE,
        [10, 20, 200, 0]
      )
    );
  });

  it("keeps the colour of a half-transparent pixel", () => {
    const pixels = toPixels([90, 80, 70, 128], CLEAR);

    fillTransparentPixels(pixels, 2, 1);

    expect(pixels).toEqual(toPixels([90, 80, 70, 128], [90, 80, 70, 0]));
  });

  it("takes the colour of the shape it's beside, not one along its row", () => {
    // A short blue shape beside a tall red one: the pixel above the blue is
    // nearer to it than to the red two columns away.
    const pixels = toPixels(CLEAR, CLEAR, RED, BLUE, CLEAR, RED);

    fillTransparentPixels(pixels, 3, 2);

    expect(Array.from(pixels.subarray(0, 4))).toEqual([10, 20, 200, 0]);
  });

  it("doesn't spread the rough colour of a faint pixel, but keeps it", () => {
    const pixels = toPixels(CLEAR, [255, 255, 0, 20], RED);

    fillTransparentPixels(pixels, 3, 1);

    expect(pixels).toEqual(toPixels([200, 10, 20, 0], [255, 255, 0, 20], RED));
  });

  it("leaves an image with no transparency, or nothing visible, alone", () => {
    const opaque = toPixels(RED, BLUE);
    const empty = toPixels(CLEAR, CLEAR);

    expect(fillTransparentPixels(opaque, 2, 1)).toBe(false);
    expect(opaque).toEqual(toPixels(RED, BLUE));
    expect(fillTransparentPixels(empty, 1, 2)).toBe(true);
    expect(empty).toEqual(toPixels(CLEAR, CLEAR));
  });
});

describe("encodePng", () => {
  it("writes the pixels as given, hidden colours included", async () => {
    const pixels = toPixels(RED, [200, 10, 20, 0], BLUE, [10, 20, 200, 0]);
    const blob = await encodePng(pixels, 2, 2);
    const png = Buffer.from(await blob.arrayBuffer());
    const dataLength = png.readUInt32BE(33);

    expect(png.readUInt32BE(16)).toBe(2);
    expect(png.readUInt32BE(20)).toBe(2);
    expect(png.toString("latin1", 37, 41)).toBe("IDAT");
    // The checksum every PNG ends with.
    expect(png.readUInt32BE(png.length - 4)).toBe(0xae426082);
    expect(Array.from(inflateSync(png.subarray(41, 41 + dataLength)))).toEqual([
      0,
      ...pixels.subarray(0, 8),
      0,
      ...pixels.subarray(8)
    ]);
  });
});
