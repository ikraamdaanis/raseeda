import { describe, expect, it } from "vitest";
import { sniffImageFormat } from "~/utils/image-format";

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
