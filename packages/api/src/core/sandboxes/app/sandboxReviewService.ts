import { createHash } from "node:crypto";
import { ApplicationError, type Logger } from "@broccoli/sdk";
import type { Orm } from "@broccoli/sdk/db";
import type { SecretBox } from "@broccoli/sdk/module";
import type { SecurityContext } from "@broccoli/sdk/security";

import { browserSessionRepository } from "../../auth";
import { createInstanceService } from "../../instance";
import { sandboxRepository, type StoredSandboxRun } from "../db";
import {
  REFUSAL_LOG_INTERVAL_MS,
  REVIEW_BOOTSTRAP_PATH,
  REVIEW_DEADLINE_MS,
  reviewPeoplePage,
  reviewPeopleParams,
  runOrigin,
  signSandboxTicket,
  type ReviewChoice,
  type ReviewExchangeReply,
  type ReviewPeoplePage,
  type ReviewPeopleQuery,
  type SandboxSlot,
} from "../domain";
import type { SlotReadouts } from "../ports";
import { createSandboxAccess } from "./sandboxAccess";
import { RUN_IMAGE_CHANGED, runBuildMatchesImage } from "./sandboxBuilds";
import { createSandboxReviewState, type ReviewRun, type SandboxReview } from "./sandboxReviewState";
import { readSandboxSecrets } from "./sandboxSecrets";

/** Owner browser reviews of an exact ready run, with each control decision rechecked on live. */
export interface SandboxReviewService {
  /** Binds the owner's session to the ready run and returns its one-time handoff URL. */
  open(ctx: SecurityContext, input: BrowserOpen): Promise<{ url: string }>;
  /** The run's people as the bound session may see them; null once the review is stale. */
  readPeople(
    ctx: SecurityContext,
    input: BrowserReview & ReviewPeopleQuery & { signal: AbortSignal },
  ): Promise<LiveReviewPeople | null>;
  /** The handoff URL that switches a candidate run to the confirmed target; null if the view moved. */
  confirm(
    ctx: SecurityContext,
    input: BrowserReview & { targetUserId: string; revision: string },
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
}

interface BrowserReview {
  runId: string;
  sessionId: string | null;
}

interface ReviewControl {
  slot: SandboxSlot;
  credential: string;
}

export function createSandboxReviewService(dependencies: {
  orm: Orm;
  secretBox: SecretBox;
  logger: Logger;
  clock: () => Date;
  releaseIdentity?: string;
  runUrls: Partial<Record<SandboxSlot, string>>;
  readouts?: SlotReadouts;
}): SandboxReviewService {
  const { orm, clock, logger, readouts, releaseIdentity, runUrls } = dependencies;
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
      const origin = runOrigin(run, await input.publicOrigin(), runUrls[key.slot]);
      const liveOrigin = await input.trustedLiveOrigin();
      const opened = state.open({
        run: key,
        ownerId,
        sessionId: input.sessionId!,
        sessionExpiresAt: session.expiresAt,
        mode: run.build.packages.length > 0 ? "CANDIDATE" : "DEMO",
        origin,
        liveOrigin,
        display: { name: sandbox.name.slice(0, 160), release: run.build.release.slice(0, 100) },
      });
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
    async confirm(ctx, { runId, sessionId, targetUserId, revision }) {
      const review = await current.candidate(ctx, { runId, sessionId });
      if (!review) return refused("CONFIRM", runId);
      const handoff = state.confirm(review.run, review.id, targetUserId, revision);
      return handoff ? handoffUrl(review.origin, handoff) : refused("CONFIRM_PENDING", runId);
    },
    revokeRun: (runId) => state.revokeRun(runId),
  };
}

function reviewControl(
  { orm, clock, secretBox }: { orm: Orm; clock: () => Date; secretBox: SecretBox },
  state: ReturnType<typeof createSandboxReviewState>,
  current: ReturnType<typeof reviewAuthority>,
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

function reviewAuthority(
  orm: Orm,
  clock: () => Date,
  state: ReturnType<typeof createSandboxReviewState>,
) {
  const instances = createInstanceService();
  const sessions = browserSessionRepository(orm);
  const runs = sandboxRepository(orm);
  const session = async (ownerId: string, sessionId: string | null) => {
    if (sessionId === null) return null;
    const [instance, browser] = await Promise.all([
      instances.readInstance(orm),
      sessions.find(sessionId),
    ]);
    const now = clock();
    const deadline = instance.demoDeadlineOf(ownerId);
    return instance.ownerUserId === ownerId &&
      browser?.userId === ownerId &&
      browser.actingAsEmployeeId === null &&
      browser.expiresAt > now &&
      (!deadline || deadline > now)
      ? browser
      : null;
  };
  const valid = async (review: SandboxReview) => {
    if (!(await session(review.ownerId, review.sessionId))) return false;
    const ready = readyRunOf(await runs.findRun(review.run.runId));
    return ready !== null && state.findReview(ready, review.id) !== null;
  };
  return {
    session,
    valid,
    async candidate(ctx: SecurityContext, { runId, sessionId }: BrowserReview, reviewId?: string) {
      if (!ownerOf(ctx) || !sessionId) return null;
      const ready = readyRunOf(await runs.findRun(runId));
      const review = ready && state.findForSession(ready, sessionId);
      if (review?.mode !== "CANDIDATE" || (reviewId && review.id !== reviewId)) return null;
      return (await valid(review)) ? review : null;
    },
    async controlRun(ctx: SecurityContext, { slot, credential }: ReviewControl) {
      ctx.requireSystem();
      const credentialHash = credentialDigest(credential);
      const found = await runs.findByCredential(credentialHash);
      const key = readyRunOf(found?.run ?? null);
      return key?.slot === slot ? { key } : null;
    },
  };
}

function credentialDigest(credential: string) {
  return createHash("sha256").update(credential).digest("hex");
}

function ownerOf(ctx: SecurityContext): string {
  ctx.requireOwnIdentity();
  ctx.require("DEVELOP_MODULES");
  if (ctx.isSystem || ctx.agentConnection || !ctx.user?.isOwner) {
    throw new ApplicationError("FORBIDDEN", REOPEN);
  }
  return ctx.user.userId;
}

function readyRunOf(run: StoredSandboxRun | null): ReviewRun | null {
  if (run?.state !== "READY" || run.endedAt || !run.credentialHash) return null;
  return {
    slot: run.slot,
    sandboxId: run.sandboxId,
    runId: run.id,
    credentialHash: run.credentialHash,
  };
}

function handoffUrl(origin: string, handoff: string) {
  return { url: `${origin}${REVIEW_BOOTSTRAP_PATH}#${handoff}` };
}

const REOPEN = "Open the sandbox again from Broccoli.";
