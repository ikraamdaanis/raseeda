const SOFT_HYPHEN = "\u00ad";

// A stretch of letters this long with nowhere to break (a web address, an
// IBAN typed without spaces) may be wider than its column, so it can break
// between any two characters rather than run off the page.
const UNBREAKABLE_STRETCH_MAX_LENGTH = 20;

// Where a browser lets a line end inside a word: after a hyphen between
// letters ("PROJECT-ALPHA", not "INV-0043" or "-CHF") and after a slash a
// letter follows ("example.com/pay", not "01/12/2026").
const PAGE_BREAK_POINT = /(?<=[\p{L}\p{N}]-)(?=\p{L})|(?<=\/)(?=\p{L})/u;

// react-pdf draws a hyphen wherever a line ends between two parts of a word,
// but none at an empty part, which it treats as a space with no width.
function joinWithoutHyphen(parts: string[]) {
  return parts.flatMap((part, index) => (index === 0 ? [part] : ["", part]));
}

// The hyphenation callback of all the PDF's text, so its lines end where the
// editor's page ends them (issue #300): between words, never by hyphenating
// one, since react-pdf's own patterns are English and split links, numbers
// and names alike. A word keeps the soft hyphens typed into it.
export function breakWhereThePageDoes(word: string): string[] {
  return breakWord(
    word,
    stretch => stretch.length > UNBREAKABLE_STRETCH_MAX_LENGTH
  );
}

// The same for text set large, where a word of a few letters can be wider
// than its column: `isTooWide` says which stretches may break anywhere.
export function breakWord(
  word: string,
  isTooWide: (stretch: string) => boolean
): string[] {
  if (word.includes(SOFT_HYPHEN)) return word.split(SOFT_HYPHEN);

  return joinWithoutHyphen(
    word
      .split(PAGE_BREAK_POINT)
      .flatMap(stretch =>
        isTooWide(stretch) ? joinWithoutHyphen(Array.from(stretch)) : [stretch]
      )
  );
}
