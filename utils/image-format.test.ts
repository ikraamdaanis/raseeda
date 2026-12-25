import { describe, expect, it } from "vitest";
import { readJpegOrientation, sniffImageFormat } from "~/utils/image-format";

function bytes(...values: number[]) {
  return new Uint8Array(values);
}

function ascii(text: string) {
  return Array.from(text, character => character.charCodeAt(0));
}

describe("sniffImageFormat", () => {
  it("knows a PNG and a JPEG by their first bytes", () => {
    expect(
      sniffImageFormat(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))
    ).toBe("png");
    expect(sniffImageFormat(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0x10))).toBe(
      "jpeg"
    );
  });

  it("calls everything else something to convert", () => {
    expect(
      sniffImageFormat(
        bytes(...ascii("RIFF"), 0x24, 0, 0, 0, ...ascii("WEBPVP8 "))
      )
    ).toBe("other");
    expect(sniffImageFormat(bytes(...ascii("GIF89a")))).toBe("other");
    expect(sniffImageFormat(bytes(0, 0, 0, 0x1c, ...ascii("ftypavif")))).toBe(
      "other"
    );
    expect(sniffImageFormat(bytes(...ascii("<svg xmlns")))).toBe("other");
    expect(sniffImageFormat(bytes())).toBe("other");
  });
});

// The start of a JPEG: its opening marker, a JFIF segment, then an Exif
// segment whose one entry is the orientation, in either byte order.
function jpegWithOrientation(orientation: number, byteOrder: "MM" | "II") {
  const isLittleEndian = byteOrder === "II";
  const short = (value: number) =>
    isLittleEndian ? [value & 0xff, value >> 8] : [value >> 8, value & 0xff];
  const long = (value: number) =>
    isLittleEndian ? [...short(value), 0, 0] : [0, 0, ...short(value)];
  const exif = [
    ...ascii("Exif"),
    0,
    0,
    ...ascii(byteOrder),
    ...short(42),
    ...long(8),
    ...short(1),
    ...short(0x0112),
    ...short(3),
    ...long(1),
    ...short(orientation),
    0,
    0,
    ...long(0)
  ];

  return bytes(
    0xff,
    0xd8,
    0xff,
    0xe0,
    0,
    4,
    0,
    0,
    0xff,
    0xe1,
    (exif.length + 2) >> 8,
    (exif.length + 2) & 0xff,
    ...exif,
    0xff,
    0xda,
    0,
    2
  );
}

describe("readJpegOrientation", () => {
  it.each([1, 3, 6, 8])("reads orientation %i in either byte order", value => {
    expect(readJpegOrientation(jpegWithOrientation(value, "MM"))).toBe(value);
    expect(readJpegOrientation(jpegWithOrientation(value, "II"))).toBe(value);
  });

  it("reads past fill bytes before a segment's marker", () => {
    const jpeg = jpegWithOrientation(6, "MM");
    const exifStart = 8;

    expect(
      readJpegOrientation(
        bytes(
          ...jpeg.subarray(0, 2),
          0xff,
          0xff,
          ...jpeg.subarray(2, exifStart),
          0xff,
          ...jpeg.subarray(exifStart)
        )
      )
    ).toBe(6);
  });

  it("takes a JPEG that doesn't say as upright", () => {
    expect(
      readJpegOrientation(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xda))
    ).toBe(1);
    expect(readJpegOrientation(bytes(0xff, 0xd8))).toBe(1);
  });

  it("takes an orientation it can't read as upright", () => {
    expect(readJpegOrientation(jpegWithOrientation(0, "MM"))).toBe(1);
    expect(readJpegOrientation(jpegWithOrientation(9, "II"))).toBe(1);
    expect(
      readJpegOrientation(jpegWithOrientation(6, "MM").subarray(0, 30))
    ).toBe(1);
  });
});
