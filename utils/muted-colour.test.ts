import { describe, expect, it } from "vitest";
import { getContrastWithWhite } from "~/utils/contrast";
import { getMutedColour, getTintColour } from "~/utils/muted-colour";

describe("a layout's quieter colours", () => {
  it("mutes a text colour and keeps it readable on the page", () => {
    expect(getMutedColour("#000000")).toBe("#525252");
    expect(getContrastWithWhite(getMutedColour("#1a1a1a"))).toBeGreaterThan(
      4.5
    );
  });

  it("keeps a colour's hue in its tint", () => {
    expect(getTintColour("#1f4d3a")).toBe("#edf1ef");
  });

  it("makes a soft tint paler than a tint", () => {
    expect(getContrastWithWhite(getTintColour("#1a1a1a", "soft"))).toBeLessThan(
      getContrastWithWhite(getTintColour("#1a1a1a"))
    );
  });
});
