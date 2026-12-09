import type { ModuleDependencies } from "@getbroccoli/sdk/module";

import { createAgentConnectionService } from "../core/agentAccess";
import { createFileStorageService } from "../core/files";
import type { RecordAttachmentHandleDependencies } from "../core/records";
import { ensureSecret } from "../core/secrets";

/** The records handle's attachment dependencies: the file store, the agent connections and the ticket key. */
export function attachmentDeps(
  core: Pick<ModuleDependencies, "orm" | "transact" | "logger" | "dataDir">,
): RecordAttachmentHandleDependencies {
  return {
    transact: core.transact,
    logger: core.logger,
    files: createFileStorageService(),
    connections: createAgentConnectionService(core),
    uploadKey: () => ensureSecret(core.dataDir, "encryption-key"),
  };
}
