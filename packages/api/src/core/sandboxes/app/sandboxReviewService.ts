import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { SecretBox } from "@getbroccoli/sdk/module";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { sandboxRepository, type StoredSandboxRun } from "../db";
import {
  REFUSAL_LOG_INTERVAL_MS,
  REVIEW_BOOTSTRAP_PATH,
  REVIEW_CALL_TIMEOUT_MS,
  REVIEW_DEADLINE_MS,
  REVIEW_RETURN_PATH_DEFAULT,
  reviewAppMenuPage,
  reviewLandingPath,
  reviewPeoplePage,
  reviewPeopleParams,
  runOrigin,
  safeReviewReturnPath,
  signSandboxTicket,
  type ReviewChoice,
  type ReviewExchangeReply,
  type ReviewPeoplePage,
  type ReviewPeopleQuery,
  type SlotSites,
} from "../domain";
import { originServing } from "../helpers";
import type { SlotReadouts } from "../ports";
import { createSandboxAccess } from "./sandboxAccess";
import {
  credentialDigest,
  ownerOf,
  readyRunOf,
  REOPEN,
  reviewAuthority,
} from "./sandboxReviewAuthority";
import type { ReviewAuthority, ReviewControl } from "./sandboxReviewAuthority";
import { RUN_IMAGE_CHANGED, runBuildMatchesImage } from "./sandboxBuilds";
import { createSandboxReviewState } from "./sandboxReviewState";
import { readSandboxSecrets } from "./sandboxSecrets";

/** Owner browser reviews of an exact ready run, with each control decision rechecked on live. */
export interface SandboxReviewService {
  /** Binds the owner's session to the ready run and returns its one-time handoff URL, which opens
   * the first page the preview adds to live's menu; null while its origin is not serving yet. */
  open(ctx: SecurityContext, input: BrowserOpen): Promise<{ url: string | null }>;
  /** The run's people as the bound session may see them; null once the review is stale. */
  readPeople(
    ctx: SecurityContext,
    input: BrowserReview & ReviewPeopleQuery & { signal: AbortSignal },
  ): Promise<LiveReviewPeople | null>;
  /** The handoff URL that switches a candidate run to the confirmed target; null if the view moved. */
  confirm(
    ctx: SecurityContext,
    input: BrowserReview & { targetUserId: string; revision: string; returnPath: string },
  ): Promise<{ url: string } | null>;
  /** Whether the runner's review and its owner's live session are still valid. */
  check(ctx: SecurityContext, input: ReviewControl & { reviewId: string }): Promise<boolean>;
  /** One runner exchange, with the signed ticket for its target and the live origin to return to. */
  exchange(
    ctx: SecurityContext,
    input: ReviewControl & { origin: string; choice: ReviewChoice; deadlineAt: number },
  ): Promise<ReviewExchangeReply | null>;
  /** Marks the exchange completed, discards it, or asks whether it already committed. */
  complete(
    ctx: SecurityContext,
    input: ReviewControl & { operationId: string; disposition?: "ABANDONED" | "RECEIPT" },
  ): Promise<boolean>;
  /** Forgets the run's reviews when the run ends. */
  revokeRun(runId: string): void;
}

interface LiveReviewPeople extends ReviewPeoplePage {
  ownerId: string;
  currentUserId: string;
  revision: string;
  display?: { name: string; release: string };
}

interface BrowserOpen {
  sandboxId: string;
  sessionId: string | null;
  publicOrigin: () => Promise<string>;
  trustedLiveOrigin: () => Promise<string | null>;
  /** Live's app menu paths, which the preview's landing page must add to. */
  liveMenuPaths: readonly string[];
}

interface BrowserReview {
  runId: string;
  sessionId: string | null;
}

export function createSandboxReviewService(dependencies: {
  orm: Orm;
  secretBox: SecretBox;
  logger: Logger;
  clock: () => Date;
  releaseIdentity?: string;
  slotSites: SlotSites;
  readouts?: SlotReadouts;
  runServing?: (origin: string) => Promise<boolean>;
}): SandboxReviewService {
  const { orm, clock, logger, readouts, releaseIdentity, slotSites } = dependencies;
  const runServing = dependencies.runServing ?? originServing;
  const runs = sandboxRepository(orm);
  const state = createSandboxReviewState(clock);
  const current = reviewAuthority(orm, clock, state);
  const access = createSandboxAccess(orm);
  const lastRefusal = new Map<string, number>();
  const refused = (stage: string, runId?: string) => {
    const now = +clock();
    if (now - (lastRefusal.get(stage) ?? -Infinity) >= REFUSAL_LOG_INTERVAL_MS) {
      lastRefusal.set(stage, now);
      logger.warn({ stage, runId, outcome: "REFUSED" }, "Sandbox review refused");
    }
    return null;
  };
  return {
    ...reviewControl(dependencies, state, current, refused),
    async open(ctx, input) {
      const sandbox = await access.requireSandbox(ctx, input.sandboxId, "OPEN");
      const ownerId = ownerOf(ctx);
      const run = await runs.findLiveRun(input.sandboxId);
      const key = readyRunOf(run);
      if (!key || !run) throw new ApplicationError("CONFLICT", "The sandbox isn't running yet.");
      if (!runBuildMatchesImage(run.build, releaseIdentity)) {
        throw new ApplicationError("CONFLICT", RUN_IMAGE_CHANGED);
      }
      const session = await current.session(ownerId, input.sessionId);
      if (!session) throw new ApplicationError("FORBIDDEN", REOPEN);
      const origin = runOrigin(run, await input.publicOrigin(), slotSites);
      if (!(await runServing(origin))) return { url: null };
      const liveOrigin = await input.trustedLiveOrigin();
      const mode = run.build.packages.length > 0 ? "CANDIDATE" : "DEMO";
      const opened = state.open(
        {
          run: key,
          ownerId,
          sessionId: input.sessionId!,
          sessionExpiresAt: session.expiresAt,
          mode,
          origin,
          liveOrigin,
          display: { name: sandbox.name.slice(0, 160), release: run.build.release.slice(0, 100) },
        },
        mode === "CANDIDATE"
          ? await candidateLandingPath(run, input.liveMenuPaths, { readouts, logger })
          : REVIEW_RETURN_PATH_DEFAULT,
      );
      if (!opened) throw new ApplicationError("CONFLICT", REOPEN);
      return handoffUrl(origin, opened.handoff);
    },
    async readPeople(ctx, { runId, sessionId, signal, ...query }) {
      if (signal.aborted) return null;
      const review = await current.candidate(ctx, { runId, sessionId });
      const view = review && state.viewFor(review.run, review.id);
      if (!review || !view || signal.aborted) return refused("PEOPLE_AUTHORITY", runId);
      const transport = readouts?.transportFor(review.run.slot);
      const path = `/v1/runs/${runId}/review-people?${reviewPeopleParams(query).toString()}`;
      const reply = await transport?.get(path, signal).catch(() => null);
      const page = reply?.status === 200 ? reviewPeoplePage.safeParse(reply.body) : null;
      if (signal.aborted) return refused("PEOPLE_CANCELLED", runId);
      if (!page?.success) {
        refused("PEOPLE_REPLY", runId);
        throw new ApplicationError("UNAVAILABLE", "The sandbox can't serve this read.");
      }
      if (
        !(await current.candidate(ctx, { runId, sessionId }, review.id)) ||
        state.viewFor(review.run, review.id)?.revision !== view.revision ||
        signal.aborted
      ) {
        return refused("PEOPLE_STALE", runId);
      }
      return {
        ...page.data,
        currentUserId: view.subject,
        revision: view.revision,
        ownerId: review.ownerId,
        display: review.display,
      };
    },
    async confirm(ctx, { runId, sessionId, targetUserId, revision, returnPath }) {
      const review = await current.candidate(ctx, { runId, sessionId });
      if (!review) return refused("CONFIRM", runId);
      const handoff = state.confirm(
        review.run,
        review.id,
        targetUserId,
        revision,
        safeReviewReturnPath(returnPath),
      );
      return handoff ? handoffUrl(review.origin, handoff) : refused("CONFIRM_PENDING", runId);
    },
    revokeRun: (runId) => state.revokeRun(runId),
  };
}

function reviewControl(
  { orm, clock, secretBox }: { orm: Orm; clock: () => Date; secretBox: SecretBox },
  state: ReturnType<typeof createSandboxReviewState>,
  current: ReviewAuthority,
  refused: (stage: string, runId?: string) => null,
): Pick<SandboxReviewService, "check" | "exchange" | "complete"> {
  const runs = sandboxRepository(orm);
  return {
    async check(ctx, input) {
      const run = await current.controlRun(ctx, input);
      const review = run && state.findReview(run.key, input.reviewId);
      if (review && (await current.valid(review))) return true;
      refused("CHECK", run?.key.runId);
      return false;
    },
    async exchange(ctx, { origin, choice, deadlineAt, ...input }) {
      ctx.requireSystem();
      const deadline = Math.min(deadlineAt, +clock() + REVIEW_DEADLINE_MS);
      const review = state.reviewFor(
        { slot: input.slot, credentialHash: credentialDigest(input.credential) },
        choice,
      );
      if (!review || review.origin !== origin || deadline <= +clock()) return refused("EXCHANGE");
      const run = await current.controlRun(ctx, input);
      if (!run || !(await current.valid(review))) {
        return refused("EXCHANGE", run?.key.runId);
      }
      const sandbox = await runs.find(run.key.sandboxId);
      if (!sandbox) return refused("EXCHANGE_SANDBOX", run.key.runId);
      const { sandboxKey } = readSandboxSecrets(secretBox, sandbox.secrets);
      const operation = state.begin(run.key, choice, deadline);
      if (!operation || operation.review.id !== review.id)
        return refused("EXCHANGE_STALE", run.key.runId);
      return {
        id: operation.id,
        reviewId: review.id,
        ownerId: review.ownerId,
        targetUserId: operation.targetUserId,
        kind: operation.kind,
        liveOrigin: review.liveOrigin ?? null,
        returnPath: operation.returnPath,
        expiresAt: review.expiresAt.toISOString(),
        ticket: signSandboxTicket(
          { sandboxId: run.key.sandboxId, runId: run.key.runId, userId: operation.targetUserId },
          sandboxKey,
          clock(),
          operation.expiresAt,
        ),
      };
    },
    async complete(ctx, { operationId, disposition, ...input }) {
      const run = await current.controlRun(ctx, input);
      if (!run) return false;
      if (disposition === "RECEIPT") return !!state.findCompleted(run.key, operationId);
      const operation = state.findOperation(run.key, operationId);
      if (!operation) return false;
      if (disposition === "ABANDONED") {
        state.discard(run.key, operationId);
        return true;
      }
      if (!(await current.valid(operation.review))) {
        state.discard(run.key, operationId);
        refused("COMPLETION_STALE", run.key.runId);
        return false;
      }
      return state.complete(run.key, operationId) !== null;
    },
  };
}

function handoffUrl(origin: string, handoff: string) {
  return { url: `${origin}${REVIEW_BOOTSTRAP_PATH}#${handoff}` };
}

/**
 * The first page `run`'s menu adds to live's, read through its runner; a preview that doesn't answer
 * opens at its start.
 */
async function candidateLandingPath(
  run: StoredSandboxRun,
  liveMenuPaths: readonly string[],
  { readouts, logger }: { readouts?: SlotReadouts; logger: Logger },
): Promise<string> {
  const signal = AbortSignal.timeout(REVIEW_CALL_TIMEOUT_MS);
  const reply = await readouts
    ?.transportFor(run.slot)
    ?.get(`/v1/runs/${run.id}/app-menu`, signal)
    .catch(() => null);
  const page = reply?.status === 200 ? reviewAppMenuPage.safeParse(reply.body) : null;
  if (!page?.success) {
    logger.warn({ runId: run.id, outcome: "NO_LANDING" }, "Sandbox preview menu unreadable");
    return REVIEW_RETURN_PATH_DEFAULT;
  }
  return reviewLandingPath(liveMenuPaths, page.data.paths);
}
