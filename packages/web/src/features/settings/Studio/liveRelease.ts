import type { StudioQuery } from "@/__generated__/graphql";

type ActiveRelease = NonNullable<NonNullable<StudioQuery["sandboxes"]>["activeRelease"]>;

/** Live's release as a tab compares it: its id and when it was released; null when nothing is live. */
export type LiveRelease = Pick<ActiveRelease, "id" | "releasedAt"> | null;

/** Whether live's release differs from the one a tab started from, by its id or its release time. */
export function liveReleaseChanged(first: LiveRelease, next: LiveRelease): boolean {
  return (
    (first?.id ?? null) !== (next?.id ?? null) ||
    (first?.releasedAt ?? null) !== (next?.releasedAt ?? null)
  );
}
