import type { Orm } from "@getbroccoli/sdk/db";
import type { SecretBox } from "@getbroccoli/sdk/module";

import { sandboxRepository } from "../db";
import { signSandboxTicket } from "../domain";
import type { SandboxAccess } from "./sandboxAccess";
import { requireReadyReadoutRun } from "./sandboxReadoutRefusals";
import { readSandboxSecrets } from "./sandboxSecrets";
import type { SandboxService } from "./sandboxService";

export function createSampleTicketIssuer({
  orm,
  access,
  secretBox,
  clock,
}: {
  orm: Orm;
  secretBox: SecretBox;
  access: SandboxAccess;
  clock: () => Date;
}): SandboxService["sampleTicket"] {
  return async (ctx, { runId, personName }, checkDeadline) => {
    const { run, sandbox } = await access.requireAgentDemoRun(ctx, runId, checkDeadline);
    requireReadyReadoutRun(run);
    checkDeadline?.();
    await sandboxRepository(orm).touch(sandbox.id, clock());
    checkDeadline?.();
    const ticket = signSandboxTicket(
      { sandboxId: sandbox.id, runId: run.id, personName },
      readSandboxSecrets(secretBox, sandbox.secrets).sandboxKey,
      clock(),
    );
    return { runId: run.id, ticket };
  };
}
