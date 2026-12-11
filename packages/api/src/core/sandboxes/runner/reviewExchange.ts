import type { Logger } from "@getbroccoli/sdk";

import {
  type BrowserAdmission,
  REVIEW_CALL_TIMEOUT_MS,
  reviewExchangeReply,
  type ReviewChoice,
  type ReviewExchangeReply,
} from "../domain";
import type { ControlSender } from "../http";
import type { LogBuffer } from "./logBuffer";
import { exchangeChildSession } from "./reviewChild";
import type { reviewCookies } from "./reviewCookies";

export interface ReviewDependencies {
  run: BrowserAdmission & { sandboxId: string; credential: string; candidate: boolean };
  child: { port: number; token: string };
  control: ControlSender;
  logs: LogBuffer;
  serving: AbortSignal;
  logger: Logger;
}

export interface Binding {
  reviewId: string;
  ownerId: string;
  userId: string;
  fingerprint: string;
  expiresAt: number;
  liveOrigin: string | null;
  busy: boolean;
  retirementOnly: boolean;
}

export interface CurrentBinding {
  digest: string;
  session: string;
  binding: Binding;
  isCurrent: () => boolean;
}

interface SwapRequest {
  current: CurrentBinding | null;
  cookie: string;
  connected: () => boolean;
  deadline: AbortSignal;
  deadlineAt: number;
}

export function createReviewExchange(
  { run, control, child, logs, logger }: ReviewDependencies,
  bindings: Map<string, Binding>,
  cookies: ReturnType<typeof reviewCookies>,
) {
  const ask = (path: string, body: unknown, signal: AbortSignal) =>
    control.send({
      method: "POST",
      path: `/v1/run/review/${path}`,
      credential: run.credential,
      signal: AbortSignal.any([signal, AbortSignal.timeout(REVIEW_CALL_TIMEOUT_MS)]),
      body,
    });
  return {
    async check(binding: Binding, deadline: AbortSignal) {
      const reply = await ask("check", { reviewId: binding.reviewId }, deadline);
      if (reply.status !== 200 || deadline.aborted) throw new ReviewRefused(401);
    },
    async swap(choice: ReviewChoice, input: SwapRequest, origin: string) {
      const { cookie, current, deadline, deadlineAt } = input;
      requireDeliverable(input);
      if (current?.binding.busy) throw new ReviewRefused(409);
      if (current) current.binding.busy = true;
      let operation: ReviewExchangeReply | undefined;
      let childMayHaveCommitted = false;
      let completionRequested = false;
      try {
        const reply = await ask("exchange", { origin, choice, deadlineAt }, deadline);
        if (reply.status !== 200) throw new ReviewRefused(401);
        operation = reviewExchangeReply.parse(reply.body);
        requireDeliverable(input);
        if (
          operation.kind === "SWITCH" &&
          (operation.reviewId !== current?.binding.reviewId || current.binding.retirementOnly)
        ) {
          throw new ReviewRefused(401);
        }
        childMayHaveCommitted = true;
        const swapped = await exchangeChildSession(child, operation, current?.session, deadline);
        if (swapped.status === 401) {
          childMayHaveCommitted = false;
          throw new ReviewRefused(409);
        }
        if (swapped.status !== 204) throw new ReviewRefused(503);
        const updated = cookies.issue(swapped.cookies, cookie, operation.expiresAt, origin);
        if (!updated) throw new ReviewRefused(503);
        requireDeliverable(input);
        completionRequested = true;
        await completeExchange(ask, operation, deadline, () => auditSwitch(logs, operation!, run));
        requireDeliverable(input);
        storeBinding(bindings, updated, operation, current?.digest);
        return { cookies: updated.cookies, returnPath: operation.returnPath };
      } catch (error) {
        if (childMayHaveCommitted && current) current.binding.retirementOnly = true;
        if (operation && !completionRequested && !deadline.aborted) {
          await ask(
            "complete",
            { operationId: operation.id, disposition: "ABANDONED" },
            deadline,
          ).catch(() => null);
        }
        if (operation) logIncomplete(logger, run, operation, childMayHaveCommitted, error);
        throw childMayHaveCommitted ? new ReviewRefused(401) : error;
      } finally {
        if (current) current.binding.busy = false;
      }
    },
  };
}

function requireDeliverable({ connected, current, deadline }: SwapRequest) {
  if (!connected() || deadline.aborted || (current && !current.isCurrent())) {
    throw new ReviewRefused(401);
  }
}

async function completeExchange(
  ask: (path: string, body: unknown, signal: AbortSignal) => ReturnType<ControlSender["send"]>,
  { id: operationId }: ReviewExchangeReply,
  signal: AbortSignal,
  audit: () => void,
): Promise<void> {
  const reply = await ask("complete", { operationId }, signal).catch(() => null);
  if (reply?.status === 200) {
    audit();
    return;
  }
  if (!reply && !signal.aborted) {
    const receipt = await ask("complete", { operationId, disposition: "RECEIPT" }, signal).catch(
      () => null,
    );
    if (receipt?.status === 200) audit();
  }
  throw new ReviewRefused(401);
}

function logIncomplete(
  logger: Logger,
  run: ReviewDependencies["run"],
  operation: ReviewExchangeReply,
  childMayHaveCommitted: boolean,
  error: unknown,
) {
  const outcome = childMayHaveCommitted
    ? "DELIVERY_UNCONFIRMED"
    : error instanceof ReviewRefused && error.status < 500
      ? "REFUSED"
      : "UNAVAILABLE";
  logger.warn(
    {
      runId: run.runId,
      sandboxId: run.sandboxId,
      operationId: operation.id,
      operation: operation.kind,
      outcome,
    },
    "Sandbox review did not finish",
  );
}

function storeBinding(
  bindings: Map<string, Binding>,
  proof: { digest: string; fingerprint: string },
  operation: ReviewExchangeReply,
  previous: string | undefined,
) {
  if (previous) bindings.delete(previous);
  for (const [digest, binding] of bindings) {
    if (binding.expiresAt <= Date.now() || binding.reviewId === operation.reviewId)
      bindings.delete(digest);
  }
  if (bindings.size >= 64) bindings.delete(bindings.keys().next().value!);
  bindings.set(proof.digest, {
    reviewId: operation.reviewId,
    ownerId: operation.ownerId,
    userId: operation.targetUserId,
    expiresAt: Date.parse(operation.expiresAt),
    fingerprint: proof.fingerprint,
    liveOrigin: operation.liveOrigin,
    busy: false,
    retirementOnly: false,
  });
}

function auditSwitch(
  logs: LogBuffer,
  operation: ReviewExchangeReply,
  run: ReviewDependencies["run"],
) {
  if (operation.kind === "SWITCH")
    logs.appendRunner(
      JSON.stringify({
        event: "sandbox_switch_exchange",
        outcome: "COMPLETED",
        operationId: operation.id,
        sandboxId: run.sandboxId,
        runId: run.runId,
        ownerUserId: operation.ownerId,
        targetUserId: operation.targetUserId,
      }),
    );
}

export class ReviewRefused extends Error {
  constructor(readonly status: number) {
    super();
  }
}
