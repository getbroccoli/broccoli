/**
 * The view's id: one per module page pattern, so every parent's page shares it; a list outside an
 * app page has one address, so its address is its id.
 */
export function savedViewListId(
  scope: { moduleId: string; path: string } | null,
  pathname: string,
  recordType: string,
): string {
  return scope
    ? `page:${scope.moduleId}:${scope.path}:${recordType}`
    : `page:${pathname}:${recordType}`;
}
