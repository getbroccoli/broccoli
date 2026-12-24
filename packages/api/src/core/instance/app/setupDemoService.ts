import { ApplicationError } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { instanceRepository } from "../db";
import { demoExpiry } from "../domain";
import { lockHeldSetup, type OwnerUser, saveOwner } from "./ownerService";
import { newSetupToken, saveSetupSession } from "./setupSessionService";

/**
 * The demo company's start in the caller's transaction: it completes the import step and
 * fills the demo company. The imports module provides it.
 */
export type DemoStart = (ctx: SecurityContext, tx: Tx) => Promise<void>;

/**
 * Deletes every employee and everything about them, such as documents, processes, tasks and each
 * module's data, in the caller's transaction. The modules provide it, composed at startup.
 */
export type ClearWorkspace = (ctx: SecurityContext, tx: Tx) => Promise<void>;

/** What self-hosted setup needs from the modules for the demo. */
export interface SetupDemo {
  /** The demo company's start, run when setup starts the demo. */
  prepareStart: () => Promise<DemoStart>;
  /** Run when the demo's owner resets setup. */
  clearWorkspace: ClearWorkspace;
}

/** The demo started from self-hosted setup and left before its deadline. */
export interface SetupDemoService {
  /**
   * Starts the demo for the browser holding self-hosted setup at the `import` step: makes the
   * user that `createOwner` creates the provisional owner, runs `startDemo`, which completes
   * setup now that an owner exists, gives the demo its deadline and ends the setup session.
   * Refuses with `OwnerExistsError`, `SetupInProgressError`, or CONFLICT at another step.
   */
  startDemoAtSetup: <Owner extends OwnerUser>(
    ctx: SecurityContext,
    tx: Tx,
    session: { token: string | null; now: Date },
    createOwner: () => Promise<Owner>,
    startDemo: DemoStart,
  ) => Promise<Owner>;
  /**
   * Fills a new sandbox's database: makes a credentialless user `owner` the owner, past the
   * company step, then runs `startDemo`, which completes setup. The demo has no deadline.
   */
  startSandboxDemo: (
    ctx: SecurityContext,
    tx: Tx,
    owner: { id: string; name: string; email: string },
    startDemo: DemoStart,
  ) => Promise<void>;
  /**
   * Ends the demo for its provisional owner before the deadline and takes setup back to the
   * company step: runs `clearWorkspace`, removes the owner and its deadline, runs `deleteOwner`,
   * which deletes the provisional user, and gives this browser a new setup session, returned
   * for its cookie. The company and the AI source stay. Refuses with FORBIDDEN anyone else,
   * after the deadline, or without a demo.
   */
  exitDemo: (
    ctx: SecurityContext,
    tx: Tx,
    exit: { userId: string; now: Date },
    reset: { clearWorkspace: ClearWorkspace; deleteOwner: () => Promise<void> },
  ) => Promise<{ token: string; expiresAt: Date }>;
}

export function createSetupDemoService(): SetupDemoService {
  return {
    async startDemoAtSetup(ctx, tx, { token, now }, createOwner, startDemo) {
      ctx.requireSystem();
      const current = await lockHeldSetup(tx, { token, now });
      if (current.step !== "import") {
        throw new ApplicationError("CONFLICT", "Name the company before starting the demo.");
      }
      const owner = await saveOwner(tx, await createOwner(), current);
      await startDemo(ctx, tx);
      const instance = instanceRepository(tx);
      await instance.saveDemoExpiresAt(demoExpiry(now));
      await instance.clearSetupSession();
      return owner;
    },
    async startSandboxDemo(ctx, tx, owner, startDemo) {
      ctx.requireSystem();
      const instance = instanceRepository(tx);
      const current = await instance.lockInstance();
      // The demo company is the sandbox's, so the company step takes no answer.
      const next = current.completeCompanyStep();
      if (!next || current.setupSession) {
        throw new ApplicationError("CONFLICT", "The sandbox database has already started setup.");
      }
      current.requireUnclaimedOwner();
      await instance.insertCredentiallessUser(owner);
      await saveOwner(tx, { user: owner }, next);
      await startDemo(ctx, tx);
    },
    async exitDemo(ctx, tx, { userId, now }, { clearWorkspace, deleteOwner }) {
      ctx.require("RESET_WORKSPACE");
      const instance = instanceRepository(tx);
      const exited = (await instance.lockInstance()).exitDemo(userId, now);
      await clearWorkspace(ctx, tx);
      // The instance row references the user, so it lets go before the user is deleted.
      await instance.clearOwner(exited.step);
      await instance.saveDemoExpiresAt(exited.demoExpiresAt);
      await deleteOwner();
      return saveSetupSession(tx, newSetupToken(), now);
    },
  };
}
