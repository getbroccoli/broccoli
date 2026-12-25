import { randomUUID } from "node:crypto";
import type { Orm } from "@getbroccoli/sdk/db";
import { SDK_VERSION } from "@getbroccoli/sdk/module";

import { fileStorage } from "./statelessServices";
import { modulePackages } from "../../src/modules/modulePackages";
import type { SandboxLive } from "./sandboxes";

// The API depends on no module, so Example's packager comes by path and only here.
// eslint-disable-next-line broccoliImports/import-rules
export { buildExamplePackage } from "../../../module-example/test/support/buildExamplePackage";
// eslint-disable-next-line broccoliImports/import-rules
export { buildExampleVersion } from "../../../module-example/test/support/buildExampleVersion";

/** Stores a built package as an agent's upload and returns the row's fields. */
export async function storeExamplePackage(
  orm: Orm,
  live: SandboxLive,
  {
    bytes,
    digest,
    version,
    connection,
    submittedBy,
    submittedAt = new Date("2026-01-01T00:00:00Z"),
  }: {
    bytes: Buffer;
    digest: string;
    version: string;
    connection?: string;
    submittedBy?: string;
    submittedAt?: Date;
  },
) {
  const fileId = await fileStorage.storeFile(orm, {
    content: bytes,
    mimeType: "application/gzip",
  });
  const packageId = randomUUID();
  const userId = submittedBy ?? live.owner.user!.userId;
  const viaAgentConnection = connection ?? live.agent.agentConnection!.id;
  const fields = { module: "acme.example", version, digest, submittedAt, viaAgentConnection };
  await orm.insert(modulePackages).values({
    ...fields,
    id: packageId,
    submittedBy: userId,
    fileId,
    manifest: { sdk: SDK_VERSION, webSdk: "^0.1.4", dependsOn: [] },
  });
  return { ...fields, packageId, submittedBy: { userId, displayName: "User" } };
}
