import { Text } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/types";

// A word too long to fit its column (a URL, say) may break anywhere; any
// other stays whole, so text wraps between words rather than hyphenating
// them, as the editor's fields wrap it.
const UNBREAKABLE_WORD_MAX_LENGTH = 20;

export function keepWordsWhole(word: string) {
  return word.length > UNBREAKABLE_WORD_MAX_LENGTH ? Array.from(word) : [word];
}

// Each line gets its own <Text>. An empty <Text> has no height in react-pdf, so
// a blank line renders as a single space to keep the vertical gap the editor's
// textarea shows.
export function PdfMultilineText({
  text,
  style,
  wholeWords = false
}: {
  text: string;
  style: Style;
  // Wrap between words instead of hyphenating them.
  wholeWords?: boolean;
}) {
  return text.split("\n").map((line, lineIndex) => (
    <Text
      key={lineIndex}
      style={style}
      hyphenationCallback={wholeWords ? keepWordsWhole : undefined}
    >
      {line || " "}
    </Text>
  ));
}
