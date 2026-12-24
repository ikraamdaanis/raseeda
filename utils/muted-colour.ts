import { toSixDigitHex } from "~/utils/to-six-digit-hex";

// How far a muted colour sits from the text colour towards the white page.
const MUTED_TOWARDS_WHITE = 0.32;

// How far a tint sits from its colour towards the white page: a wash that
// text of any colour still reads on.
const TINT_TOWARDS_WHITE = 0.92;

const SOFT_TOWARDS_WHITE = 0.955;

function mixWithWhite(colour: string, towardsWhite: number) {
  const hex = toSixDigitHex(colour);
  const channels = [1, 3, 5].map(start => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16);

    return Math.round(channel + (255 - channel) * towardsWhite)
      .toString(16)
      .padStart(2, "0");
  });

  return `#${channels.join("")}`;
}

// A quieter version of a text colour, for the labels a layout plays down. It
// keeps the colour's hue and stays readable on the page: black comes out
// about #525252.
export function getMutedColour(colour: string) {
  return mixWithWhite(colour, MUTED_TOWARDS_WHITE);
}

// A pale wash of a colour, for a layout's band and boxes; soft, paler
// still, for a wash of the text colour, which is close to black.
export function getTintColour(
  colour: string,
  strength: "tint" | "soft" = "tint"
) {
  return mixWithWhite(
    colour,
    strength === "soft" ? SOFT_TOWARDS_WHITE : TINT_TOWARDS_WHITE
  );
}
