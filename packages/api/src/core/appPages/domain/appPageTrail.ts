import type { CheckedAppPage } from "./checkAppPages";

/**
 * The module's pages above this one, shortest first: those whose static path is a strict prefix,
 * by whole segments, of this page's path and whose root is a Page with a title.
 */
export function trailOf(
  pages: readonly CheckedAppPage[],
  page: CheckedAppPage,
): { title: string; address: string }[] {
  // shortcut: no record titles in module trails, add when a module page nests under a record page
  return pages
    .filter(
      (ancestor) =>
        ancestor.moduleId === page.moduleId &&
        ancestor.segments.length < page.segments.length &&
        ancestor.segments.every(
          (segment, index) =>
            segment.kind === "static" &&
            page.segments[index]?.kind === "static" &&
            page.segments[index].text === segment.text,
        ),
    )
    .sort((a, b) => a.segments.length - b.segments.length)
    .flatMap((ancestor) => {
      const root = ancestor.spec.elements[ancestor.spec.root];
      const title = root?.type === "Page" ? root.props.title : undefined;
      return typeof title === "string" && title ? [{ title, address: ancestor.path }] : [];
    });
}
