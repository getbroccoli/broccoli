import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  configuredCandidateAdmission,
  createFileStorageService,
  createSandboxService,
} from "@broccoli/api";
import { modulePackages, type SandboxLive } from "@broccoli/api/testing";
import { buildExampleVersion } from "@broccoli/module-example/testing";

type ExampleVersion = "0.1.0" | "0.1.1";
const archives = new Map<ExampleVersion, ReturnType<typeof buildExampleVersion>>();

export function sandboxExampleArchive(version: ExampleVersion = "0.1.0") {
  let archive = archives.get(version);
  if (!archive) {
    archive = buildExampleVersion({ version });
    archives.set(version, archive);
  }
  const { path, digest } = archive;
  const entry = { moduleId: "acme.example", version, digest };
  return { entry, path, bytes: readFileSync(path) };
}

export async function storeSandboxExample(live: SandboxLive, version: ExampleVersion = "0.1.0") {
  const { orm } = live.dependencies;
  const { entry, bytes, path } = sandboxExampleArchive(version);
  const fileId = await createFileStorageService().storeFile(orm, {
    content: bytes,
    mimeType: "application/gzip",
  });
  const packageId = randomUUID();
  await orm.insert(modulePackages).values({
    id: packageId,
    module: entry.moduleId,
    version,
    digest: entry.digest,
    fileId,
    submittedBy: live.owner.user!.userId,
    viaAgentConnection: live.agent.agentConnection!.id,
    submittedAt: new Date(),
    manifest: { sdk: "^0.1.0", webSdk: "^0.1.4", dependsOn: [] },
  });
  return { entry, bytes, path, fileId, packageId };
}

export function dedicatedSandboxService(live: SandboxLive) {
  return createSandboxService({
    ...live.dependencies,
    admission: configuredCandidateAdmission({
      mode: "self_hosted",
      publicUrl: "https://live.test",
      agentSandboxRunUrl: "https://*.runs.test",
    }),
  });
}
