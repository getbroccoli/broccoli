import { t } from "@/i18n";

import { TIME } from "./sandboxText";

/** A moment as a card says it: "today 09:40", "Thu 15:52" or "27 Nov 15:52", in the browser's time zone. */
export function releaseMoment(value: string, now: Date, style: "short" | "long"): string {
  const moment = new Date(value);
  const time = TIME.format(moment);
  const daysAgo = calendarDaysAgo(moment, now);
  if (daysAgo === 0) return t("sandboxes.moment.today", { time });
  if (daysAgo > 0 && daysAgo <= RECENT_DAYS) return `${WEEKDAY[style].format(moment)} ${time}`;
  return `${DAY.format(moment)} ${time}`;
}

/** A digest's first four and last three hex characters: "sha256:cd34…a81". */
export function shortDigest(digest: string): string {
  const prefix = digest.startsWith(DIGEST_PREFIX) ? DIGEST_PREFIX : "";
  const hex = digest.slice(prefix.length);
  return `${prefix}${hex.slice(0, 4)}…${hex.slice(-3)}`;
}

/** A run's ID shortened to the characters that tell runs apart. */
export function shortRunId(id: string): string {
  return id.slice(0, RUN_ID_SHOWN_LENGTH);
}

/** What is under review, by module and version: "acme.expenses 0.1.1", or the release alone. */
export function reviewedPackages(
  packages: readonly { module: string; version: string }[],
  release: string,
): string {
  if (packages.length === 0) return release;
  return packages.map(({ module, version }) => `${module} ${version}`).join(", ");
}

/** Whether a release attempt needs its own status card, rather than the live card of the release. */
export function showsAttempt(
  attempt: { id: string; phase: string },
  activeRelease: { id: string } | null | undefined,
): boolean {
  return !(attempt.phase === "RELEASED" && attempt.id === activeRelease?.id);
}

/** The approvals to list as cards: every one but the release live runs. */
export function listedApprovals<T extends { node: { id: string } }>(
  edges: readonly T[],
  activeRelease: { approval: { id: string } } | null | undefined,
): T[] {
  const released = activeRelease?.approval.id;
  return edges.filter(({ node }) => node.id !== released);
}

/** Who approved a build: the viewer as "you", anyone else by name. */
export function approverName({
  approvedBy,
  approvedByViewer,
}: {
  approvedBy: string;
  approvedByViewer: boolean;
}): string {
  return approvedByViewer ? t("sandboxes.approval.you") : approvedBy;
}

/** How many local calendar days ago a moment fell, so a time of day never changes the count. */
function calendarDaysAgo(moment: Date, now: Date): number {
  const momentDay = Date.UTC(moment.getFullYear(), moment.getMonth(), moment.getDate());
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((today - momentDay) / DAY_MS);
}

/** How far back a moment still reads by its weekday; a week on, the date says more. */
const RECENT_DAYS = 6;

const DAY_MS = 24 * 60 * 60 * 1000;

const DIGEST_PREFIX = "sha256:";

/** A run's ID is 36 characters; its first eight already name the run to a reader. */
const RUN_ID_SHOWN_LENGTH = 8;

const WEEKDAY = {
  short: new Intl.DateTimeFormat("en-GB", { weekday: "short" }),
  long: new Intl.DateTimeFormat("en-GB", { weekday: "long" }),
};

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
