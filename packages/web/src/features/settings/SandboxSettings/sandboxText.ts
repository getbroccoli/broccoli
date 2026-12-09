import type {
  SandboxBuildContentsFragment,
  SandboxBuildReleaseAttemptFragment,
  SandboxBuildReleasePhase,
  SandboxReleaseReadinessQuery,
  SandboxReleaseRevertRefusal,
  SandboxRevertPreviewQuery,
  SandboxRunState,
  SandboxSlot,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

/** What a sandbox is doing, from its latest run; no run, or an ended one, is stopped. */
export type SandboxState = "running" | "starting" | "stopped" | "failed";

type BroccoliImage = { release: string; releaseIdentity?: string | null };

export function sameBroccoliImage(build: BroccoliImage, live?: BroccoliImage | null): boolean {
  if (!live) return false;
  return build.releaseIdentity
    ? build.releaseIdentity === live.releaseIdentity
    : build.release === live.release;
}

export function sandboxState(run: { state: SandboxRunState } | null): SandboxState {
  switch (run?.state) {
    case "READY":
      return "running";
    case "PREPARING":
    case "RELEASING":
      return "starting";
    case "FAILED":
      return "failed";
    default:
      return "stopped";
  }
}

/** "Now" while it runs, else "Today 08:15", "Yesterday" or "1 Dec", in the browser's time zone. */
export function lastUsedText(lastUsedAt: string, now: Date, running: boolean): string {
  if (running) return t("sandboxes.lastUsed.now");
  const used = new Date(lastUsedAt);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(used, now)) return t("sandboxes.lastUsed.today", { time: TIME.format(used) });
  if (sameDay(used, yesterday)) return t("sandboxes.lastUsed.yesterday");
  return DAY.format(used);
}

/** The build under a sandbox's name: "0.9.2 + acme.example 0.1.0", or "0.9.2, current release" while live runs the same. */
export function buildText(
  release: string,
  packages: readonly { module: string; version: string }[],
  sameAsLive = false,
): string {
  if (packages.length > 0) {
    const named = packages.map(({ module, version }) => `${module} ${version}`).join(", ");
    return t("sandboxes.build.withPackages", { release, packages: named });
  }
  return sameAsLive ? t("sandboxes.build.current", { release }) : release;
}

/** Who created a sandbox: an agent is named after the person who started it. */
export function creatorName({
  createdBy,
  createdByAgent,
}: {
  createdBy: string;
  createdByAgent: boolean;
}): string {
  return createdByAgent ? t("sandboxes.panel.agentOf", { person: createdBy }) : createdBy;
}

/** What the owner may do with a sandbox; only agents start, restart or reset in the agent slot. */
export type SandboxAction = "open" | "start" | "stop" | "reset" | "delete";

export function sandboxActions(slot: SandboxSlot, state: SandboxState): SandboxAction[] {
  const people = slot !== "AGENT";
  switch (state) {
    case "running":
      return people ? ["open", "stop", "reset", "delete"] : ["open", "stop", "delete"];
    case "starting":
      return ["stop", "delete"];
    default:
      return people ? ["start", "reset", "delete"] : ["delete"];
  }
}

/** The slot's address as people type it: host and port, no scheme. */
export function slotHost(url: string): string {
  // URL encodes a run URL's leading wildcard as %2A; show it as configured.
  return new URL(url).host.replace(/^%2A\./, "*.");
}

export const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

function sameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

const RELEASE_TIME = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

export function formatReleaseTime(value: string) {
  return RELEASE_TIME.format(new Date(value));
}

/** Match the ready live build to the release the owner was watching. */
export function isReadyRelease(
  readback: SandboxReleaseReadinessQuery["sandboxes"] | undefined,
  attempt: SandboxBuildReleaseAttemptFragment,
) {
  const live = readback?.liveBuild;
  const build = attempt.approval.build;
  return Boolean(
    attempt.phase === "RELEASED" &&
    readback?.activeRelease?.id === attempt.id &&
    live?.releaseIdentity &&
    live.releaseIdentity === build.releaseIdentity &&
    samePackages(live.packages, build.packages),
  );
}

type ReleaseBuild = Pick<SandboxBuildContentsFragment, "release" | "releaseIdentity" | "packages">;

type ReleaseRevertReadback = {
  activeRelease: { id: string } | null;
  releaseAttempt: {
    id: string;
    phase: SandboxBuildReleasePhase;
    revert: { refusal: SandboxReleaseRevertRefusal | null; revertedAt: string | null } | null;
  } | null;
  liveBuild: ReleaseBuild | null;
};

/** The lines of the changes a revert would lose, one label per record type. */
export function revertChangeLines(changes: readonly RecordTypeChanges[] | null): string[] {
  if (!changes) return [t("sandboxes.revert.changesUnknown")];
  if (changes.length === 0) return [t("sandboxes.revert.noChanges")];
  const labelled = LABELLED_RECORD_TYPES.flatMap(({ recordType, label }) => {
    const rows = changes.filter((change) => change.recordType === recordType);
    return rows.length ? [revertLine(t(label), sumChanges(rows))] : [];
  });
  const others = changes.filter(
    (change) => !LABELLED_RECORD_TYPES.some(({ recordType }) => recordType === change.recordType),
  );
  return others.length > 0
    ? [...labelled, revertLine(t("sandboxes.revert.type.other"), sumChanges(others))]
    : labelled;
}

/** Live runs the previous build again once a revert is done. */
export function isRevertedRelease(
  readback: ReleaseRevertReadback | undefined,
  releaseId: string,
  previousBuild: ReleaseBuild,
): boolean {
  const attempt = readback?.releaseAttempt;
  const live = readback?.liveBuild;
  return Boolean(
    attempt?.id === releaseId &&
    attempt.phase === "RELEASE_REVERTED" &&
    attempt.revert?.revertedAt &&
    readback?.activeRelease?.id !== releaseId &&
    sameBroccoliImage(previousBuild, live) &&
    live &&
    samePackages(live.packages, previousBuild.packages),
  );
}

/** How a confirmed revert stands: still running, done, refused, or never recorded. */
export function revertProgress(
  readback: ReleaseRevertReadback | undefined,
  {
    releaseId,
    previousBuild,
  }: { releaseId: string; previousBuild: ReleaseBuild | null | undefined },
  { discovering }: { discovering: boolean },
): "reverting" | "reverted" | "refused" | "missing" {
  if (!readback) return "reverting";
  if (readback.releaseAttempt?.revert?.refusal) return "refused";
  if (previousBuild && isRevertedRelease(readback, releaseId, previousBuild)) return "reverted";
  if (!discovering && readback.releaseAttempt?.revert == null) return "missing";
  return "reverting";
}

/** Match an acknowledged attempt exactly, or rule out the old attempt after response loss. */
export function selectReleaseAttempt(
  attempt: SandboxBuildReleaseAttemptFragment | null | undefined,
  submission?: { attemptId: string | null; previousAttemptId: string | null } | null,
) {
  if (!attempt || attempt.id === submission?.previousAttemptId) {
    return { attempt: null, superseded: false };
  }
  const superseded = submission?.attemptId != null && submission.attemptId !== attempt.id;
  return { attempt: superseded ? null : attempt, superseded };
}

export function watchReleaseAttempt(
  pending: SandboxBuildReleaseAttemptFragment,
  attempt: SandboxBuildReleaseAttemptFragment | null | undefined,
) {
  return selectReleaseAttempt(attempt, { attemptId: pending.id, previousAttemptId: null });
}

/** Whether live has yet to finish this release; refused, failed and released attempts are final. */
export function isPendingRelease<T extends Pick<SandboxBuildReleaseAttemptFragment, "phase">>(
  attempt: T | null | undefined,
): attempt is T & { phase: "RELEASE_REQUESTED" | "RELEASE_ACTIVATED" } {
  return attempt?.phase === "RELEASE_REQUESTED" || attempt?.phase === "RELEASE_ACTIVATED";
}

/** Whether a released attempt has a confirmed revert that live has not finished or refused. */
export function isPendingRevert<
  T extends Pick<SandboxBuildReleaseAttemptFragment, "phase" | "revert">,
>(attempt: T | null | undefined): attempt is T & { phase: "RELEASED" } {
  return (
    attempt?.phase === "RELEASED" &&
    attempt.revert !== null &&
    attempt.revert.refusal === null &&
    attempt.revert.revertedAt === null
  );
}

/** What failed after activation: the module's unapplied migrations, never guessing one of several. */
export function releaseFailureText({
  failure,
  failedMigration,
}: Pick<SandboxBuildReleaseAttemptFragment, "failure" | "failedMigration">): string | null {
  if (!failure) return null;
  if (failure !== "MIGRATION_FAILED") return t("sandboxes.releaseRequest.failure.start");
  if (!failedMigration) return t("sandboxes.releaseRequest.failure.unknownMigration");
  const module = failedMigration.moduleId ?? t("sandboxes.releaseRequest.failure.broccoli");
  const [first, ...others] = failedMigration.migrations;
  if (!first) return t("sandboxes.releaseRequest.failure.unnamedMigrations", { module });
  if (others.length === 0) {
    return t("sandboxes.releaseRequest.failure.migration", { module, migration: first });
  }
  const migrations = failedMigration.migrations.join(", ");
  return t("sandboxes.releaseRequest.failure.migrations", { module, migrations });
}

/** What the release card says, from the revert outcome first and the release otherwise. */
export function releaseStatusText(
  attempt: SandboxBuildReleaseAttemptFragment,
  liveBuild: SandboxBuildContentsFragment | null | undefined,
): string {
  if (attempt.revert?.refusal) {
    return t(`sandboxes.revert.refusal.${attempt.revert.refusal}`);
  }
  if (isPendingRevert(attempt)) return t("sandboxes.revert.pending");
  if (attempt.phase === "RELEASE_REVERTED") {
    return liveBuild
      ? t("sandboxes.revert.done", {
          previous: buildText(liveBuild.release, liveBuild.packages),
        })
      : t("sandboxes.releaseRequest.phase.RELEASE_REVERTED");
  }
  if (attempt.refusal) return t(`sandboxes.releaseRequest.refusal.${attempt.refusal}`);
  return releaseFailureText(attempt) ?? t(`sandboxes.releaseRequest.phase.${attempt.phase}`);
}

export function shouldPollReleaseStatus({
  knownPending,
  discovering,
  missing,
}: {
  knownPending: boolean;
  discovering: boolean;
  missing: boolean;
}) {
  return knownPending || (discovering && missing);
}

export function releaseReadinessAction(
  attempt: SandboxBuildReleaseAttemptFragment,
  readiness: {
    loading: boolean;
    error: Error | undefined;
    data: SandboxReleaseReadinessQuery["sandboxes"] | undefined;
  },
) {
  if (readiness.loading) return "wait";
  if (readiness.error) return "retry-readiness";
  return isReadyRelease(readiness.data, attempt) ? "reload" : "finish";
}

/** Record types with their own copy; every other type is summed as other records. */
const LABELLED_RECORD_TYPES = [
  { recordType: "employee", label: "sandboxes.revert.type.people" },
  { recordType: "time_off", label: "sandboxes.revert.type.timeOff" },
] as const;

type RecordTypeChanges = NonNullable<
  SandboxRevertPreviewQuery["sandboxes"]["revertPreview"]["changes"]
>[number];

type RecordTypeCounts = Omit<RecordTypeChanges, "recordType">;

function samePackages(
  first: readonly { digest: string }[],
  second: readonly { digest: string }[],
): boolean {
  return (
    first.length === second.length &&
    first.every(({ digest }, index) => digest === second[index]?.digest)
  );
}

function sumChanges(rows: readonly RecordTypeChanges[]): RecordTypeCounts {
  return rows.reduce<RecordTypeCounts>(
    (total, row) => ({
      created: total.created + row.created,
      updated: total.updated + row.updated,
      deleted: total.deleted + row.deleted,
      createdThenDeleted: total.createdThenDeleted + row.createdThenDeleted,
    }),
    { created: 0, updated: 0, deleted: 0, createdThenDeleted: 0 },
  );
}

function revertLine(label: string, counts: RecordTypeCounts): string {
  return t("sandboxes.revert.line", { label, parts: revertParts(counts).join(", ") });
}

function revertParts({
  created,
  updated,
  deleted,
  createdThenDeleted,
}: RecordTypeCounts): string[] {
  const parts: string[] = [];
  if (created > 0) parts.push(t("sandboxes.revert.part.added", { count: String(created) }));
  if (updated > 0) parts.push(t("sandboxes.revert.part.changed", { count: String(updated) }));
  if (deleted > 0) parts.push(t("sandboxes.revert.part.deleted", { count: String(deleted) }));
  if (createdThenDeleted > 0) {
    parts.push(t("sandboxes.revert.part.addedAndDeleted", { count: String(createdThenDeleted) }));
  }
  return parts;
}
