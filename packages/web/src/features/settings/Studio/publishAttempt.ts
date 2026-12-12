import type { StudioQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

type Attempt = NonNullable<NonNullable<StudioQuery["sandboxes"]>["lastPublishAttempt"]>;

export type StepState = "pending" | "active" | "done";

/** The three steps of a publish: back up, update data, restart. */
export function publishSteps(
  attempt: Attempt | null,
  reachable: boolean,
): [StepState, StepState, StepState] {
  if (!attempt) return ["active", "pending", "pending"];
  if (!reachable) return ["done", "done", "active"];
  if (attempt.phase === "RELEASE_REQUESTED") return ["active", "pending", "pending"];
  if (attempt.phase === "RELEASE_ACTIVATED") return ["done", "active", "pending"];
  return ["done", "done", "done"];
}

/** The history line of a publish attempt. */
export function historyOutcome(attempt: Attempt): string {
  if (attempt.outcome !== "PUBLISHED") return t(`studio.history.${attempt.outcome}`);
  if (attempt.requestedByViewer) return t("studio.history.PUBLISHED.viewer");
  return t("studio.history.PUBLISHED.person", { name: attempt.requestedBy });
}

/** Who published a version: the owner as "you", else by name. */
export function publishedBy(attempt: Attempt): string {
  if (attempt.requestedByViewer) return t("studio.published.byYou");
  return t("studio.published.by", { name: attempt.requestedBy });
}

/** Whether a publish or undo is under way, so the page rereads often and a lost connection is no error. */
export function isPublishing(attempt: Attempt | null): boolean {
  return (
    attempt?.outcome === "PUBLISH_IN_PROGRESS" || attempt?.outcome === "PUBLISH_UNDO_IN_PROGRESS"
  );
}

/** Whether the page reloads: the publish or undo it watched has just finished, so menus and pages changed. */
export function shouldReload(previous: Attempt | null | undefined, next: Attempt | null): boolean {
  if (!previous || previous.id !== next?.id) return false;
  const publishDone = previous.outcome === "PUBLISH_IN_PROGRESS" && next.outcome === "PUBLISHED";
  const undoDone =
    previous.outcome === "PUBLISH_UNDO_IN_PROGRESS" && next.outcome === "PUBLISH_UNDONE";
  return publishDone || undoDone;
}
