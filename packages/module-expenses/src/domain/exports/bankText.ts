/** Letters that hold no accent to strip, in the capitals banks take. */
const PLAIN_LETTERS: Readonly<Record<string, string>> = {
  Æ: "AE",
  Ð: "D",
  Đ: "D",
  Ł: "L",
  Ø: "O",
  Œ: "OE",
  Þ: "TH",
};

/** The longest name or reference a UK bank passes on. */
export const BANK_TEXT_LENGTH = 18;

/**
 * Text as UK bank files take it: capitals, digits, spaces and `. - / &`, up to 18 characters.
 * "Zoë O’Brien" becomes "ZOE O BRIEN"; "" when nothing is left.
 */
export function bankText(text: string): string {
  return text
    .toUpperCase()
    .replace(/[ÆÐĐŁØŒÞ]/g, (letter) => PLAIN_LETTERS[letter]!)
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^A-Z0-9.\-/& ]/g, " ")
    .replace(/ +/g, " ")
    .trim()
    .slice(0, BANK_TEXT_LENGTH)
    .trimEnd();
}
