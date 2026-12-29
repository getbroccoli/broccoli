import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  configuredCandidateAdmission,
  createFileStorageService,
  createSandboxService,
} from "@getbroccoli/api";
import { modulePackages, type SandboxLive } from "@getbroccoli/api/testing";
import {
  buildExamplePackage,
  buildExampleVersion,
  exampleModule,
} from "@getbroccoli/module-example/testing";

type ExampleVersion = "0.1.0" | "0.1.1";
const archives = new Map<ExampleVersion, { bytes: Buffer<ArrayBuffer>; digest: string }>();

export function sandboxExampleArchive(version: ExampleVersion = "0.1.0") {
  let archive = archives.get(version);
  if (!archive) {
    using built =
      version === exampleModule.version ? buildExamplePackage() : buildExampleVersion({ version });
    archive = { bytes: Buffer.from(readFileSync(built.path)), digest: built.digest };
    archives.set(version, archive);
  }
  const { bytes, digest } = archive;
  const entry = { moduleId: "acme.example", version, digest };
  return { entry, bytes };
}

export async function storeSandboxExample(live: SandboxLive, version: ExampleVersion = "0.1.0") {
  const { orm } = live.dependencies;
  const { entry, bytes } = sandboxExampleArchive(version);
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
    manifest: { sdk: exampleModule.sdkRange, webSdk: "^0.1.4", dependsOn: [] },
  });
  return { entry, bytes, fileId, packageId };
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
