export type ImageSize = { width: number; height: number };

/** The block shown while an image uploads when the browser cannot read the image's own size. */
const DEFAULT_UPLOAD_SIZE: ImageSize = { width: 160, height: 96 };

/**
 * The size of an upload block: the image's own shape, no wider than the editor, so the text does
 * not jump when the image arrives.
 */
export function uploadBlockSize(
  naturalSize: ImageSize | undefined,
  availableWidth: number,
): ImageSize {
  const size = isMeasured(naturalSize) ? naturalSize : DEFAULT_UPLOAD_SIZE;
  if (availableWidth <= 0 || size.width <= availableWidth) return { ...size };

  const height = Math.round((size.height * availableWidth) / size.width);
  // A very wide image keeps a measurable height, so its shape stays readable.
  return { width: availableWidth, height: Math.max(1, height) };
}

function isMeasured(size: ImageSize | undefined): size is ImageSize {
  return size !== undefined && size.width > 0 && size.height > 0;
}
