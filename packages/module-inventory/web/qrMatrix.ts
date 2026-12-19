import encodeQR from "@paulmillr/qr";

/** Medium error correction and a two-module quiet zone, as the labels print them. */
const QR_OPTIONS = { ecc: "medium" as const, border: 2 };

/** The QR code of `text` as a boolean matrix: true is a dark module. */
export function qrMatrix(text: string): boolean[][] {
  return encodeQR(text, "raw", QR_OPTIONS);
}
