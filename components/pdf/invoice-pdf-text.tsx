import { Text } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/types";
import type { ReactNode } from "react";
import { createContext, useContext } from "react";
import { withFallbackFonts } from "~/utils/pdf-fallback-fonts";
import { breakToFit } from "~/utils/pdf-line-breaks";

// How wide, in points, the column the text sits in is. react-pdf breaks a
// word without knowing the room it has, so each column says: the page gives
// the width inside its margins, and every part that divides its room gives
// each share to what it holds.
const PdfColumnWidth = createContext(Number.POSITIVE_INFINITY);

// Tells the text inside it how wide its column is: a width in points, or
// what it comes to given the width of the column this one sits in. Only
// this and PdfText read the width, so the parts stay plain functions of
// their props.
export function PdfColumn({
  width,
  children
}: {
  width: number | ((outerWidth: number) => number);
  children: ReactNode;
}) {
  const outerWidth = useContext(PdfColumnWidth);

  return (
    <PdfColumnWidth
      value={typeof width === "number" ? width : width(outerWidth)}
    >
      {children}
    </PdfColumnWidth>
  );
}

// A text given a width of its own sets in that, not its column's.
function getOwnWidth(style: Style) {
  return Math.min(
    ...[style.width, style.maxWidth].filter(width => typeof width === "number")
  );
}

// The PDF's text. A word wider than its column breaks to fit it, and any
// other stays whole (`breakToFit`). What its font can't draw is set in one
// that can (`withFallbackFonts`).
export function PdfText({
  style,
  minPresenceAhead,
  children
}: {
  style: Style;
  minPresenceAhead?: number;
  children: ReactNode;
}) {
  const columnWidth = Math.min(useContext(PdfColumnWidth), getOwnWidth(style));

  return (
    <Text
      style={
        typeof children === "string"
          ? withFallbackFonts(style, children)
          : style
      }
      minPresenceAhead={minPresenceAhead}
      hyphenationCallback={breakToFit(style, columnWidth)}
    >
      {children}
    </Text>
  );
}

// Each line gets its own text. An empty one has no height in react-pdf, so
// a blank line renders as a single space to keep the vertical gap the editor's
// textarea shows.
export function PdfMultilineText({
  text,
  style
}: {
  text: string;
  style: Style;
}) {
  return text.split("\n").map((line, lineIndex) => (
    <PdfText key={lineIndex} style={style}>
      {line || " "}
    </PdfText>
  ));
}
