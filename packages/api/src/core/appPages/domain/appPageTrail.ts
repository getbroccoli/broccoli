import { matchAddress } from "./appPagePath";
import type { CheckedAppPage, RecordParam } from "./checkAppPages";

/**
 * The module's pages above this one, shortest first: those whose path is a strict prefix, by whole
 * segments, of this page's path, a param matching a param of the same name that finds the same
 * record the same way. Each crumb's address
 * fills its params from `params`, the opened address's; its title is the record its last param
 * names, by `titles`, else its root Page's title. An ancestor with neither has no crumb.
 */
export function trailOf(
  pages: readonly CheckedAppPage[],
  page: CheckedAppPage,
  params: Readonly<Record<string, string>>,
  titles: Readonly<Record<string, string>>,
): { title: string; address: string }[] {
  return pages
    .filter(
      (ancestor) =>
        ancestor.moduleId === page.moduleId &&
        ancestor.segments.length < page.segments.length &&
        ancestor.segments.every((segment, index) => {
          const own = page.segments[index];
          return segment.kind === "static"
            ? own?.kind === "static" && own.text === segment.text
            : own?.kind === "param" &&
                own.name === segment.name &&
                sameBinding(ancestor.recordParams[own.name], page.recordParams[own.name]);
        }),
    )
    .sort((a, b) => a.segments.length - b.segments.length)
    .flatMap((ancestor) => {
      const last = ancestor.segments.at(-1);
      const root = ancestor.spec.elements[ancestor.spec.root];
      const pageTitle = root?.type === "Page" ? root.props.title : undefined;
      const title =
        (last?.kind === "param" ? titles[last.name] : undefined) ??
        (typeof pageTitle === "string" ? pageTitle : undefined);
      const address = `/${ancestor.segments
        .map((segment) =>
          segment.kind === "static" ? segment.text : encodeURIComponent(params[segment.name] ?? ""),
        )
        .join("/")}`;
      // A crumb leads to its ancestor only: a static page can win the filled address.
      return title && matchAddress(pages, address)?.page === ancestor ? [{ title, address }] : [];
    });
}

function sameBinding(a: RecordParam | undefined, b: RecordParam | undefined): boolean {
  return a?.recordType === b?.recordType && a?.field === b?.field;
}
