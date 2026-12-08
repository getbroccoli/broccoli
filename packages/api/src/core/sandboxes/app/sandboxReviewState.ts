import { createHash, randomBytes } from "node:crypto";
import type { SandboxSlot } from "../../sandboxSites";
import type { ReviewChoice } from "../domain";

export interface ReviewRun {
  slot: SandboxSlot;
  sandboxId: string;
  runId: string;
  credentialHash: string;
}

interface ReviewStart {
  run: ReviewRun;
  ownerId: string;
  sessionId: string;
  sessionExpiresAt: Date;
  mode: "DEMO" | "CANDIDATE";
  origin: string;
  liveOrigin?: string | null;
  display?: { name: string; release: string };
}

export interface SandboxReview extends Omit<ReviewStart, "sessionExpiresAt"> {
  id: string;
  expiresAt: Date;
}

export interface ReviewOperation {
  id: string;
  review: SandboxReview;
  kind: "OPEN" | "SWITCH";
  targetUserId: string;
  expiresAt: Date;
}

/** Volatile review state. Its callers recheck live session and run authority before decisions. */
export interface SandboxReviewState {
  open(start: ReviewStart): { review: SandboxReview; handoff: string } | null;
  findForSession(run: ReviewRun, sessionId: string): SandboxReview | null;
  findReview(run: ReviewRun, reviewId: string): SandboxReview | null;
  viewFor(run: ReviewRun, reviewId: string): ReviewView | null;
  confirm(run: ReviewRun, reviewId: string, targetUserId: string, revision: string): string | null;
  reviewFor(
    runner: Pick<ReviewRun, "slot" | "credentialHash">,
    choice: ReviewChoice,
  ): SandboxReview | null;
  begin(run: ReviewRun, choice: ReviewChoice, deadlineAt?: number): ReviewOperation | null;
  findOperation(run: ReviewRun, operationId: string): ReviewOperation | null;
  findCompleted(run: ReviewRun, operationId: string): ReviewOperation | null;
  complete(run: ReviewRun, operationId: string): ReviewOperation | null;
  discard(run: ReviewRun, operationId: string): void;
  revokeRun(runId: string): void;
}

export function createSandboxReviewState(clock: () => Date): SandboxReviewState {
  const runs = new Map<string, ReviewEntry[]>();
  const current = (run: ReviewRun) => currentReviews(runs, run, clock());
  return {
    ...reviewOperations(current, clock),
    open({ sessionExpiresAt, ...start }) {
      const now = clock();
      const expiresAt = new Date(Math.min(+sessionExpiresAt, +now + REVIEW_LIFETIME_MS));
      if (expiresAt <= now) return null;
      const entries = current(start.run).filter(
        ({ review }) => review.sessionId !== start.sessionId,
      );
      if (entries.length >= MAX_REVIEWS) return null;
      const review = { ...start, id: opaqueId(), expiresAt };
      const entry = { review };
      const handoff = issueHandoff(entry, "OPEN", review.ownerId, now);
      runs.set(start.run.runId, [...entries, entry]);
      return { review, handoff };
    },
    findForSession: (run, sessionId) =>
      current(run).find(({ review }) => review.sessionId === sessionId)?.review ?? null,
    findReview: (run, reviewId) =>
      current(run).find(({ review }) => review.id === reviewId)?.review ?? null,
    viewFor: (run, reviewId) =>
      current(run).find(({ review }) => review.id === reviewId)?.view ?? null,
    confirm(run, reviewId, targetUserId, revision) {
      const entry = current(run).find(({ review }) => review.id === reviewId);
      if (!entry?.view || entry.review.mode !== "CANDIDATE" || entry.operation) return null;
      if (entry.view.revision !== revision || entry.view.subject === targetUserId) return null;
      return issueHandoff(entry, "SWITCH", targetUserId, clock());
    },
    reviewFor(runner, choice) {
      const entries = [...runs.values()]
        .flat()
        .filter(
          ({ review }) =>
            review.run.slot === runner.slot && review.run.credentialHash === runner.credentialHash,
        );
      return (
        resolveChoice(
          entries.filter((entry) => keepsReview(entry, clock())),
          choice,
        )?.entry.review ?? null
      );
    },
    revokeRun: (runId) => {
      runs.delete(runId);
    },
  };
}

function reviewOperations(current: (run: ReviewRun) => ReviewEntry[], clock: () => Date) {
  const resolve = (run: ReviewRun, choice: ReviewChoice) => resolveChoice(current(run), choice);
  const withOperation = (run: ReviewRun, operationId: string) =>
    current(run).find(({ operation }) => operation?.id === operationId);
  return {
    begin(run: ReviewRun, choice: ReviewChoice, deadlineAt = Infinity): ReviewOperation | null {
      const selection = resolve(run, choice);
      if (!selection) return null;
      const { entry, kind, targetUserId } = selection;
      const now = +clock();
      const expiresAt = new Date(
        Math.min(
          +entry.review.expiresAt,
          now + HANDOFF_LIFETIME_MS,
          deadlineAt,
          entry.pending?.expiresAt ?? Infinity,
        ),
      );
      if (+expiresAt <= now) return null;
      entry.pending = undefined;
      entry.operation = { id: opaqueId(), review: entry.review, kind, targetUserId, expiresAt };
      return entry.operation;
    },
    findOperation: (run: ReviewRun, operationId: string) =>
      withOperation(run, operationId)?.operation ?? null,
    findCompleted: (run: ReviewRun, operationId: string) =>
      current(run).find(({ completed }) => completed?.id === operationId)?.completed ?? null,
    complete(run: ReviewRun, operationId: string) {
      const entry = withOperation(run, operationId);
      if (!entry?.operation) return null;
      const operation = entry.operation;
      entry.operation = undefined;
      entry.completed = operation;
      entry.view = { subject: operation.targetUserId, revision: opaqueId() };
      return operation;
    },
    discard(run: ReviewRun, operationId: string) {
      const entry = withOperation(run, operationId);
      if (entry) entry.operation = undefined;
    },
  };
}

function currentReviews(runs: Map<string, ReviewEntry[]>, run: ReviewRun, now: Date) {
  const entries = (runs.get(run.runId) ?? []).filter((entry) => keepsReview(entry, now));
  if (entries.length > 0) runs.set(run.runId, entries);
  else runs.delete(run.runId);
  return entries.filter(({ review }) => sameRun(review.run, run));
}

function resolveChoice(entries: ReviewEntry[], choice: ReviewChoice) {
  if (choice.kind === "DEMO") {
    const entry = entries.find(({ review }) => review.id === choice.reviewId);
    return entry?.view && entry.review.mode === "DEMO" && !entry.operation
      ? { entry, kind: "SWITCH" as const, targetUserId: choice.targetUserId }
      : null;
  }
  const digest = handoffDigest(choice.handoff);
  const entry = entries.find(({ pending }) => pending?.digest === digest);
  if (!entry?.pending || entry.operation) return null;
  if (entry.pending.kind === "SWITCH" && choice.boundReviewId !== entry.review.id) return null;
  return { entry, kind: entry.pending.kind, targetUserId: entry.pending.targetUserId };
}

interface ReviewEntry {
  review: SandboxReview;
  view?: ReviewView;
  pending?: {
    digest: string;
    kind: ReviewOperation["kind"];
    targetUserId: string;
    expiresAt: number;
  };
  operation?: ReviewOperation;
  completed?: ReviewOperation;
}

interface ReviewView {
  subject: string;
  revision: string;
}

const REVIEW_LIFETIME_MS = 2 * 60 * 60 * 1000;
const HANDOFF_LIFETIME_MS = 2 * 60 * 1000;
const MAX_REVIEWS = 64;

function keepsReview(entry: ReviewEntry, now: Date): boolean {
  if (entry.review.expiresAt <= now) return false;
  if (entry.pending && entry.pending.expiresAt <= +now) entry.pending = undefined;
  if (entry.operation && entry.operation.expiresAt <= now) entry.operation = undefined;
  if (entry.completed && entry.completed.expiresAt <= now) entry.completed = undefined;
  return entry.view !== undefined || entry.pending !== undefined || entry.operation !== undefined;
}

function issueHandoff(
  entry: ReviewEntry,
  kind: ReviewOperation["kind"],
  targetUserId: string,
  now: Date,
): string {
  const handle = opaqueId();
  entry.pending = {
    digest: handoffDigest(handle),
    kind,
    targetUserId,
    expiresAt: Math.min(+entry.review.expiresAt, +now + HANDOFF_LIFETIME_MS),
  };
  return handle;
}

function sameRun(a: ReviewRun, b: ReviewRun): boolean {
  return (
    a.runId === b.runId &&
    a.sandboxId === b.sandboxId &&
    a.slot === b.slot &&
    a.credentialHash === b.credentialHash
  );
}

function opaqueId(): string {
  return randomBytes(32).toString("base64url");
}

function handoffDigest(handle: string): string {
  return createHash("sha256").update(handle).digest("hex");
}
