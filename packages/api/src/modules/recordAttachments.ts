import type { ModuleDependencies } from "@getbroccoli/sdk/module";

import { createAgentConnectionService } from "../core/agentAccess";
import { createFileStorageService } from "../core/files";
import { securityForWrite } from "./employees";
import type { RecordAttachmentHandleDependencies } from "../core/records";
import { ensureSecret } from "../core/secrets";

/**
 * The records handle's attachment dependencies: the file store, the agent connections, the ticket
 * key, and the binding of a caller's checks to a transaction's reporting line.
 */
export function attachmentDeps(
  core: Pick<ModuleDependencies, "orm" | "transact" | "logger" | "dataDir">,
): RecordAttachmentHandleDependencies {
  return {
    transact: core.transact,
    logger: core.logger,
    files: createFileStorageService(),
    connections: createAgentConnectionService(core),
    uploadKey: () => ensureSecret(core.dataDir, "encryption-key"),
    securityForWrite,
  };
}
