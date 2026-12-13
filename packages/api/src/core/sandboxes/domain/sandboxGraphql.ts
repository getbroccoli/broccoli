import { ApplicationError } from "@getbroccoli/sdk";
import { z } from "zod";

import { MAX_SANDBOX_TICKET_LENGTH } from "./sandboxTicket";

/** The whole socket call, including its child exchange and live authority checks. */
export const READOUT_TIMEOUT_MS = 20_000;

/** The MCP body budget also bounds the runner's private request, including the ticket. */
export const MAX_GRAPHQL_RELAY_REQUEST_BYTES = 64 * 1024;
export const SANDBOX_PERSON_REFUSED_STATUS = 422;

export interface GraphqlDeadline {
  deadlineAt: number;
  signal: AbortSignal;
}

export function requireRelayTime({ deadlineAt, signal }: GraphqlDeadline): void {
  if (signal.aborted || Date.now() >= deadlineAt) throw sandboxApiUnavailable();
}

export function sandboxApiUnavailable(): ApplicationError {
  return new ApplicationError("UNAVAILABLE", "Sandbox API is unavailable.");
}

const jsonObject = z.record(z.string(), z.unknown());
const nonblank = z.string().refine((value) => value.trim().length > 0);

export const graphqlOperation = z.object({
  query: nonblank,
  variables: jsonObject.optional(),
  operationName: nonblank.optional(),
});
export type GraphqlOperation = z.infer<typeof graphqlOperation>;

export const graphqlRelayRequest = z.strictObject({
  ...graphqlOperation.shape,
  ticket: z.string().min(1).max(MAX_SANDBOX_TICKET_LENGTH),
  deadlineAt: z.number().int().positive(),
});

export const graphqlRelayReply = z.strictObject({
  result: z
    .strictObject({
      data: jsonObject.nullable().optional(),
      errors: z
        .array(z.looseObject({ message: z.string() }))
        .min(1)
        .optional(),
      extensions: jsonObject.optional(),
    })
    .refine(({ data, errors }) => data !== undefined || errors !== undefined),
});
export type GraphqlRelayReply = z.infer<typeof graphqlRelayReply>;

/** The sandbox's answer for a valid ticket naming nobody: the words the agent reads, with the name. */
export const sandboxPersonRefusal = z.strictObject({ message: z.string().min(1).max(300) });
