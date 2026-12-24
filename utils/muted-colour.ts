import { toSixDigitHex } from "~/utils/to-six-digit-hex";

// How far a muted colour sits from the text colour towards the white page.
const TOWARDS_WHITE = 0.32;

// A quieter version of a text colour, for the labels a layout plays down. It
// keeps the colour's hue and stays readable on the page: black comes out
// about #525252.
export function getMutedColour(colour: string) {
  const hex = toSixDigitHex(colour);
  const channels = [1, 3, 5].map(start => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16);

    return Math.round(channel + (255 - channel) * TOWARDS_WHITE)
      .toString(16)
      .padStart(2, "0");
  });

  return `#${channels.join("")}`;
}
