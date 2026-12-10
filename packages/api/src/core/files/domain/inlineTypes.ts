/** The only types a browser opens inline: HEIC renders in Safari alone, and the rest download. */
const INLINE_MIME_TYPES = new Set(["application/pdf", "image/png", "image/jpeg"]);

/** True for the types a preview shows inline; every other file downloads. */
export function opensInline(mimeType: string): boolean {
  return INLINE_MIME_TYPES.has(mimeType);
}
