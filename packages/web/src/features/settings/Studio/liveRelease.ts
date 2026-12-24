import type { StudioQuery } from "@/__generated__/graphql";

type Overview = NonNullable<StudioQuery["sandboxes"]>;
type PublishAttempt = Overview["publishAttempts"]["edges"][number]["node"];
type ActiveRelease = NonNullable<Overview["activeRelease"]>;

/** Live's release as a tab compares it: its id and when it was released; null when nothing is live. */
export type LiveRelease = Pick<ActiveRelease, "id" | "releasedAt"> | null;

/** Whether live's release differs from the one a tab started from, by its id or its release time. */
export function liveReleaseChanged(first: LiveRelease, next: LiveRelease): boolean {
  return (
    (first?.id ?? null) !== (next?.id ?? null) ||
    (first?.releasedAt ?? null) !== (next?.releasedAt ?? null)
  );
}

/** The version live replaced: its module's newest publish below live's in History that stayed; null when none shows. */
// shortcut: reads only History's loaded pages, so many other modules' publishes in between hide it;
// have the server return the previous version with the live release if that shows up in use.
export function versionBefore(
  edges: readonly { node: PublishAttempt }[],
  liveId: string,
): string | null {
  const at = edges.findIndex(({ node }) => node.id === liveId);
  const live = edges[at]?.node;
  if (!live) return null;
  return (
    edges
      .slice(at + 1)
      .find(
        ({ node }) => node.module === live.module && node.releasedAt && !node.revert?.revertedAt,
      )?.node.version ?? null
  );
}
