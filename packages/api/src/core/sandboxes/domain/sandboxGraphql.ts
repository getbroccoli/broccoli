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

/** Why a valid ticket's sample name reached nobody: nobody has it, or more than one person does. */
export const SANDBOX_PERSON_REFUSALS = ["UNKNOWN_PERSON", "AMBIGUOUS_PERSON"] as const;
export type SandboxPersonRefusal = (typeof SANDBOX_PERSON_REFUSALS)[number];

/** The one sample person a name reaches, or why it reaches none. */
export type SamplePerson = { id: string } | { reason: SandboxPersonRefusal };

/**
 * What the relay tells live about a ticket naming nobody: the reason, never the sandbox's words,
 * which its answer may carry beside it.
 */
export const sandboxPersonRefused = z.object({ reason: z.enum(SANDBOX_PERSON_REFUSALS) });

/** The sentence live gives the agent for a sample name the sandbox refused, named as it was asked for. */
export function personRefusalMessageOf(reason: SandboxPersonRefusal, personName: string): string {
  return reason === "AMBIGUOUS_PERSON"
    ? `${personName} doesn't name one sample person in this run.`
    : `No sample person is named ${personName} in this run.`;
}
