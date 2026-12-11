import { createHash } from "node:crypto";
import { ApplicationError } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { browserSessionRepository } from "../../auth";
import { createInstanceService } from "../../instance";
import { sandboxRepository, type StoredSandboxRun } from "../db";
import type { SandboxSlot } from "../domain";
import type { ReviewRun, SandboxReview, SandboxReviewState } from "./sandboxReviewState";

/** Who a runner's control call is about: its slot and the credential it presented. */
export interface ReviewControl {
  slot: SandboxSlot;
  credential: string;
}

/** What the owner reads when a review no longer matches their session or the ready run. */
export const REOPEN = "Open the sandbox again from Broccoli.";

/** Live's recheck of who may review a run: the owner's current session, and the runner's run. */
export interface ReviewAuthority {
  /** The browser session the owner still holds, if it is this one. */
  session(ownerId: string, sessionId: string | null): Promise<{ expiresAt: Date } | null>;
  /** Whether the owner's session and the exact ready run still hold the review. */
  valid(review: SandboxReview): Promise<boolean>;
  /** The owner's candidate review of a run, if it still holds. */
  candidate(
    ctx: SecurityContext,
    review: { runId: string; sessionId: string | null },
    reviewId?: string,
  ): Promise<SandboxReview | null>;
  /** The ready run a runner's control call is about, when its credential and slot match. */
  controlRun(ctx: SecurityContext, input: ReviewControl): Promise<{ key: ReviewRun } | null>;
}

/** Rechecks on live who may review a run, binding each decision to the exact ready run. */
export function reviewAuthority(
  orm: Orm,
  clock: () => Date,
  state: SandboxReviewState,
): ReviewAuthority {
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
    async candidate(
      ctx: SecurityContext,
      { runId, sessionId }: { runId: string; sessionId: string | null },
      reviewId?: string,
    ) {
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

export function credentialDigest(credential: string) {
  return createHash("sha256").update(credential).digest("hex");
}

/** The owner acting as themselves, by live user id; refuses anyone else. */
export function ownerOf(ctx: SecurityContext): string {
  ctx.requireOwnIdentity();
  ctx.require("DEVELOP_MODULES");
  if (ctx.isSystem || ctx.agentConnection || !ctx.user?.isOwner) {
    throw new ApplicationError("FORBIDDEN", REOPEN);
  }
  return ctx.user.userId;
}

export function readyRunOf(run: StoredSandboxRun | null): ReviewRun | null {
  if (run?.state !== "READY" || run.endedAt || !run.credentialHash) return null;
  return {
    slot: run.slot,
    sandboxId: run.sandboxId,
    runId: run.id,
    credentialHash: run.credentialHash,
  };
}
