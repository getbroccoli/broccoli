/** Saves a file the browser holds to the viewer's downloads. */
export function saveFile(filename: string, content: Blob): void {
  const url = URL.createObjectURL(content);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.hidden = true;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/**
 * Saves the file a route answered with, under the name its `Content-Disposition` header gives.
 * Check `response.ok` first: a refusal is saved too.
 */
export async function saveResponseFile(response: Response, fallbackName: string): Promise<void> {
  saveFile(
    filenameOf(response.headers.get("content-disposition")) ?? fallbackName,
    await response.blob(),
  );
}

/** The file name a `Content-Disposition` header names, or null when it names none. */
export function filenameOf(contentDisposition: string | null): string | null {
  const match = /(?:^|;)\s*filename="?([^";]+)"?/i.exec(contentDisposition ?? "");
  return match?.[1]?.trim() || null;
}
