import { ApplicationError } from "@getbroccoli/sdk";
import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { sandboxRepository, type StoredSandbox, type StoredSandboxRun } from "../db";
import {
  agentMayRead,
  requireSandboxAction,
  requireSandboxCaller,
  SANDBOX_NOT_FOUND,
  type SandboxAction,
} from "../domain";

/** Who may act on a sandbox or one of its runs, read from live's rows. */
export interface SandboxAccess {
  /** The stored sandbox once the caller, or the system, may take `action` on it; reads only. */
  requireSandbox(
    ctx: SecurityContext,
    sandboxId: string,
    action: SandboxAction,
  ): Promise<StoredSandbox>;
  /** The run once the caller may take `action` on it; the system may act on any run. */
  requireRun(
    ctx: SecurityContext,
    runId: string,
    action: SandboxAction,
    checkDeadline?: () => void,
  ): Promise<{ run: StoredSandboxRun; sandbox: StoredSandbox }>;
  /** The caller's exact agent run with demo data. */
  requireAgentDemoRun(
    ctx: SecurityContext,
    runId: string,
    checkDeadline?: () => void,
  ): Promise<{ run: StoredSandboxRun; sandbox: StoredSandbox }>;
  /** True when the caller may stop this run, so a busy-slot refusal may name it. */
  mayStop(db: Orm | Tx, ctx: SecurityContext, run: StoredSandboxRun): Promise<boolean>;
}

export const RUN_NOT_FOUND = "This sandbox run doesn't exist.";

export function createSandboxAccess(orm: Orm): SandboxAccess {
  const access: SandboxAccess = {
    async requireSandbox(ctx, sandboxId, action) {
      requireSandboxCaller(ctx);
      const sandbox = await sandboxRepository(orm).find(sandboxId);
      if (!sandbox) throw new ApplicationError("NOT_FOUND", SANDBOX_NOT_FOUND);
      if (!ctx.isSystem) requireSandboxAction(ctx, sandbox, action);
      return sandbox;
    },

    async requireRun(ctx, runId, action, checkDeadline) {
      requireSandboxCaller(ctx);
      const runs = sandboxRepository(orm);
      checkDeadline?.();
      const run = await runs.findRun(runId);
      checkDeadline?.();
      const sandbox = run && (await runs.find(run.sandboxId));
      checkDeadline?.();
      if (!run || !sandbox) throw new ApplicationError("NOT_FOUND", RUN_NOT_FOUND);
      if (!ctx.isSystem) requireSandboxAction(ctx, sandbox, action, RUN_NOT_FOUND);
      return { run, sandbox };
    },

    async requireAgentDemoRun(ctx, runId, checkDeadline) {
      if (!ctx.agentConnection) throw new ApplicationError("FORBIDDEN", "Connect an agent first.");
      const { run, sandbox } = await access.requireRun(ctx, runId, "READ_RUN", checkDeadline);
      const liveCopyOn = await sandboxRepository(orm).readLiveCopy({ lock: "none" });
      if (run.slot !== "AGENT" || !agentMayRead(sandbox.startingData, liveCopyOn)) {
        throw new ApplicationError("NOT_FOUND", RUN_NOT_FOUND);
      }
      return { run, sandbox };
    },

    async mayStop(db, ctx, run) {
      const sandbox = await sandboxRepository(db).find(run.sandboxId);
      if (!sandbox) return false;
      try {
        requireSandboxAction(ctx, sandbox, "STOP");
        return true;
      } catch {
        return false;
      }
    },
  };
  return access;
}
