import { randomUUID } from "node:crypto";
import type { Orm } from "@broccoli/sdk/db";
import { sql } from "drizzle-orm";

import { fileStorage } from "./statelessServices";
import { modulePackages } from "../../src/modules/modulePackages";
import { sandboxes, sandboxRuns } from "../../src/core/sandboxes/db";
import type { SandboxLive } from "./sandboxes";

/** Stores a built package as an agent's upload and returns the row's fields. */
export async function storeExamplePackage(
  orm: Orm,
  live: SandboxLive,
  {
    bytes,
    digest,
    version,
    connection,
    submittedAt = new Date("2026-01-01T00:00:00Z"),
  }: {
    bytes: Buffer;
    digest: string;
    version: string;
    connection?: string;
    submittedAt?: Date;
  },
) {
  const fileId = await fileStorage.storeFile(orm, {
    content: bytes,
    mimeType: "application/gzip",
  });
  const packageId = randomUUID();
  const userId = live.owner.user!.userId;
  const viaAgentConnection = connection ?? live.agent.agentConnection!.id;
  const fields = { module: "acme.example", version, digest, submittedAt, viaAgentConnection };
  await orm.insert(modulePackages).values({
    ...fields,
    id: packageId,
    submittedBy: userId,
    fileId,
    manifest: { sdk: "^0.1.0", webSdk: "^0.1.4", dependsOn: [] },
  });
  return { ...fields, packageId, submittedBy: { userId, displayName: "User" } };
}

/** Every sandbox, run and queued job, for unchanged-state assertions. */
export async function sandboxStateSnapshot(orm: Orm) {
  return {
    sandboxes: await orm.select().from(sandboxes).orderBy(sandboxes.id),
    runs: await orm.select().from(sandboxRuns).orderBy(sandboxRuns.id),
    jobs: (await orm.execute(sql`select id, name, data from pgboss.job order by id`)).rows,
  };
}
