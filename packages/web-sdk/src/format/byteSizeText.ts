/** A file's size as a short label, in bytes, kilobytes or megabytes. */
export function byteSizeText(sizeBytes: number): string {
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  // Rounded up, so a size just below a megabyte never reads "1024 KB".
  const kilobytes = Math.ceil(sizeBytes / 1024);
  if (kilobytes < 1024) return `${kilobytes} KB`;
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}
