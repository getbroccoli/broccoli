/** A file's size as a short label, in bytes below a kilobyte and in megabytes above. */
export function byteSizeText(sizeBytes: number): string {
  return sizeBytes < 1024 ? `${sizeBytes} B` : `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}
