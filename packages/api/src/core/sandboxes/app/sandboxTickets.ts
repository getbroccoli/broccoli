import { ApplicationError } from "@getbroccoli/sdk";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { SecretBox } from "@getbroccoli/sdk/module";

import { sandboxRepository, type StoredSandboxRun } from "../db";
import { runOrigin, signSandboxTicket, type SlotSites } from "../domain";
import { originServing } from "../helpers";
import type { SandboxAccess } from "./sandboxAccess";
import { RUN_IMAGE_CHANGED, runBuildMatchesImage } from "./sandboxBuilds";
import { checkReadoutRun } from "./sandboxReadoutRefusals";
import { createSampleTicketIssuer } from "./sandboxSampleTicket";
import { readSandboxSecrets } from "./sandboxSecrets";
import type { SandboxService } from "./sandboxService";

export function createSandboxTickets(
  dependencies: TicketDependencies,
): Pick<SandboxService, "openTicket" | "openSampleTicket" | "sampleTicket"> {
  const { orm, transact, access, secretBox, clock, slotSites, managedOrigin, releaseIdentity } =
    dependencies;
  const runServing = dependencies.runServing ?? originServing;
  const sampleTicket = createSampleTicketIssuer(dependencies);
  return {
    async openTicket(ctx, { sandboxId }, liveOrigin) {
      const sandbox = await access.requireSandbox(ctx, sandboxId, "OPEN");
      if (!ctx.user) {
        throw new ApplicationError("FORBIDDEN", "Only the owner can develop modules.");
      }
      const runs = sandboxRepository(orm);
      if (ctx.agentConnection && !managedOrigin) await runs.touch(sandboxId, clock());
      const run = await runs.findLiveRun(sandboxId);
      if (run?.state !== "READY") {
        throw new ApplicationError("CONFLICT", "The sandbox isn't running yet.");
      }
      if (!runBuildMatchesImage(run.build, releaseIdentity)) {
        throw new ApplicationError("CONFLICT", RUN_IMAGE_CHANGED);
      }
      const origin = runOrigin(run, await liveOrigin(), slotSites);
      if (!(await runServing(origin))) return { url: null };
      const ticket = signSandboxTicket(
        { sandboxId, runId: run.id, userId: ctx.user.userId },
        readSandboxSecrets(secretBox, sandbox.secrets).sandboxKey,
        clock(),
      );
      if (managedOrigin) await touchReadyRun(transact, run, clock);
      return { url: ticketUrl(ticket, origin) };
    },

    sampleTicket,
    async openSampleTicket(ctx, input, liveOrigin) {
      const { ticket, runId } = await sampleTicket(ctx, input);
      await checkReadoutRun(orm, runId);
      const origin = runOrigin({ id: runId, slot: "AGENT" }, await liveOrigin(), slotSites);
      if (!(await runServing(origin))) {
        throw new ApplicationError(
          "CONFLICT",
          "The preview is still starting. Try again in a moment.",
        );
      }
      return { url: ticketUrl(ticket, origin) };
    },
  };
}

interface TicketDependencies {
  orm: Orm;
  transact: Transact;
  access: SandboxAccess;
  secretBox: SecretBox;
  clock: () => Date;
  slotSites: SlotSites;
  releaseIdentity?: string;
  managedOrigin?: () => Promise<string | null>;
  runServing?: (origin: string) => Promise<boolean>;
}

async function touchReadyRun(
  transact: Transact,
  run: StoredSandboxRun,
  clock: () => Date,
): Promise<void> {
  await transact(async (tx) => {
    const runs = sandboxRepository(tx);
    await runs.lock(run.sandboxId);
    const current = await runs.findLiveRun(run.sandboxId);
    if (current?.id !== run.id || current.state !== "READY") {
      throw new ApplicationError("CONFLICT", "The sandbox isn't running yet.");
    }
    await runs.touch(run.sandboxId, clock());
  });
}

function ticketUrl(ticket: string, origin: string): string {
  return `${origin}/sign-in#${ticket}`;
}
