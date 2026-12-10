import { sql } from "drizzle-orm";

import { createModulePackageService } from "../../src/modules/modulePackages";
import { agentConnectionService } from "./agentConnectionService";
import type { SandboxLive } from "./sandboxes";
import { fileStorage } from "./statelessServices";

/** Issues a write-scoped upload link to the live sandbox's agent and reads its ticket back. */
export async function uploadTicket(live: SandboxLive, clock = () => new Date()) {
  const { orm } = live.dependencies;
  const connectionId = live.agent.agentConnection!.id;
  const { rows } = await orm.execute<{ client_id: string }>(sql`
    update oauth_consent set scopes = array['broccoli:read','broccoli:write']
    where id = ${connectionId} returning client_id`);
  const service = createModulePackageService({
    ...live.dependencies,
    files: fileStorage,
    connections: agentConnectionService(orm),
    uploadKey: () => Promise.resolve(Buffer.alloc(32, 1).toString("base64url")),
    clock,
  });
  const link = await service.issueUploadLink(live.agent, {
    origin: "http://localhost",
    clientId: rows[0]!.client_id,
  });
  const token = /\\n' '([^']+)' \| curl/.exec(link.command)?.[1];
  if (!token) throw new Error("Missing upload ticket");
  const ticket = await service.readUploadTicket(token);
  if (!ticket) throw new Error("Expected a valid upload ticket");
  return { service, ticket };
}
