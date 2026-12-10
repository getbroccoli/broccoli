/** Where the browser opens or downloads the document. */
export function documentUrl(documentId: string): string {
  return `/api/documents/${documentId}`;
}
