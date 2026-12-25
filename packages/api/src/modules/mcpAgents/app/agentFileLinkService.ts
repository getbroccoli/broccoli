import { z } from "zod";
import type { Orm } from "@getbroccoli/sdk/db";

import { managedTicketRepository } from "../../../core/auth";
import { createUploadTicketSigner, type UploadTicketClaims } from "../../../core/files";

/** The one-time links through which a connected agent's shell sends or saves one file. */
export interface AgentFileLinkService {
  /** Signs a link that expires in ten minutes; null when its values are too long for one. */
  issueLink(link: AgentFileLink): Promise<{ ticket: string; expiresAt: Date } | null>;
  /** What a genuine, unexpired and unused ticket allows; null for any other. */
  readLink(ticket: string): Promise<(AgentFileLink & UploadTicketClaims) | null>;
  /** Uses the link up; false when it has expired or another request already did. */
  useUp(link: UploadTicketClaims): Promise<boolean>;
}

/** The one operation a link runs, and the connection it runs as. */
export interface AgentFileLink {
  userId: string;
  clientId: string;
  connectionId: string;
  operation: string;
  values: Record<string, unknown>;
  /** The name of the file an upload takes; none for a download. */
  fileName?: string;
}

interface AgentFileLinkDependencies {
  orm: Orm;
  /** Live's encryption key, from which the ticket key is derived. */
  uploadKey: () => Promise<string>;
  /** Now; tests pass their own. */
  clock?: () => Date;
}

export function createAgentFileLinkService({
  orm,
  uploadKey,
  clock = () => new Date(),
}: AgentFileLinkDependencies): AgentFileLinkService {
  const readLink: AgentFileLinkService["readLink"] = async (ticket) => {
    const link = SIGNER.readUploadTicket(ticket, await uploadKey(), clock());
    return link && !(await managedTicketRepository(orm).isConsumed(link.jti)) ? link : null;
  };
  return {
    async issueLink(link) {
      const key = await uploadKey();
      const now = clock();
      const signed = SIGNER.signUploadTicket(link, key, now);
      // The signer reads no ticket over its maximum length.
      return SIGNER.readUploadTicket(signed.ticket, key, now) && signed;
    },
    readLink,
    // Used tickets are deleted once they expire, so only an unexpired one is known to be unused.
    useUp: async ({ jti, expiresAt }) =>
      clock() < expiresAt && (await managedTicketRepository(orm).consume(jti, expiresAt)),
  };
}

const SIGNER = createUploadTicketSigner<AgentFileLink>(
  "broccoli agent file",
  z.object({
    userId: z.string(),
    clientId: z.string(),
    connectionId: z.string(),
    operation: z.string(),
    values: z.record(z.string(), z.unknown()),
    fileName: z.string().optional(),
  }),
);
