import type { ApplicationErrorCode, FieldError } from "@getbroccoli/sdk";

import type { AgentActivityOutcome } from "../../../../core/agentAccess";
import type { GraphqlAnswer } from "../../../../core/graphql";
import { refusalOutcomeOf, refusalText } from "../callOutcome";
import type { AgentOperation } from "./catalogue";
import { refused } from "./document";
import { isIdName } from "./plainFields";

/** What an operation's run comes to: what the agent reads, and how its activity records it. */
export interface OperationOutcome {
  outcome: AgentActivityOutcome;
  /** Only an answer, whole or cut, has content; a refusal or failure without one has its message. */
  content?: OperationContent;
  message?: string;
  /** Shown next to the content, base64. */
  image?: { mimeType: string; data: string };
  /** The operation has not run: the agent only got the link that runs it. */
  isLinkOnly?: true;
}

export interface OperationContent {
  result?: unknown;
  link?: { command: string; expiresAt: string };
  errors?: { message: string; field: string }[];
  resultOmitted?: true;
  note?: string;
}

export const READ_BEFORE_RETRY = "Read the record before trying again.";

/** The largest answer an agent gets, in bytes of JSON. */
export const MAX_ANSWER_BYTES = 100 * 1024;
/** The most rows of each list a cut answer names. */
const MAX_RECEIPT_ROWS = 500;
/** The most errors a cut answer keeps. */
const MAX_RECEIPT_ERRORS = 50;

/** Reads GraphQL's answer to one operation: what it returned, and whether Broccoli refused it. */
export function outcomeOf(
  { name, kind, path }: Extract<AgentOperation, { source: "graphql" }>,
  { data, errors = [] }: GraphqlAnswer,
): OperationOutcome {
  const result = path.reduce<unknown>(
    (value, field) => (value as Record<string, unknown> | null | undefined)?.[field],
    data,
  );
  if (errors.length > 0 && (result === null || result === undefined)) {
    return withoutResult(kind, errors[0]!);
  }
  return answered(name, kind, {
    result,
    ...(errors.length > 0 && {
      errors: errors.map(({ message, path: errorPath }) => ({
        message,
        field: (errorPath ?? []).slice(path.length).join("."),
      })),
    }),
  });
}

/** The answer, cut to its receipt when a write's is too large; a payload that saved nothing is a refusal. */
export function answered(
  name: string,
  kind: AgentOperation["kind"],
  content: OperationContent,
): OperationOutcome {
  const isTooLarge = Buffer.byteLength(JSON.stringify(content)) > MAX_ANSWER_BYTES;
  if (kind === "read") {
    if (isTooLarge) {
      throw refused(`The answer of ${name} is too large. Ask for fewer fields or a smaller page.`);
    }
    return { outcome: "answered_by_broccoli", content };
  }
  const isRefusal = savedNothing(content.result);
  return {
    outcome: isRefusal ? payloadRefusalOf(content.result) : "answered_by_broccoli",
    content: {
      ...(isTooLarge
        ? {
            result: receiptOf(content.result),
            ...(content.errors && { errors: content.errors.slice(0, MAX_RECEIPT_ERRORS) }),
            resultOmitted: true,
            note: `The result was too large. This is its error and ids, at most ${MAX_RECEIPT_ROWS} rows of each list and ${MAX_RECEIPT_ERRORS} errors.`,
          }
        : content),
      ...(isRefusal && { note: READ_BEFORE_RETRY }),
    },
  };
}

function withoutResult(
  kind: AgentOperation["kind"],
  { message, extensions }: NonNullable<GraphqlAnswer["errors"]>[number],
): OperationOutcome {
  if (extensions?.code === "INTERNAL_SERVER_ERROR") {
    return { outcome: "failed_in_broccoli", message: failureText(kind) };
  }
  const fieldErrors = (extensions?.fieldErrors ?? []) as FieldError[];
  const text = refusalText({ message, fieldErrors });
  return {
    outcome: refusalOutcomeOf(extensions?.code, fieldErrors),
    message: kind === "write" ? `${text} ${READ_BEFORE_RETRY}` : text,
  };
}

/** What the agent reads when Broccoli broke: a write may have been saved first, so it never says to repeat it. */
export function failureText(kind: AgentOperation["kind"]): string {
  return kind === "write"
    ? `Broccoli could not finish this, and may have saved it. ${READ_BEFORE_RETRY}`
    : "Broccoli could not answer; try again.";
}

/** Whether a payload tells of an error or of rows left alone, and names nothing it saved. */
function savedNothing(result: unknown): boolean {
  if (!isObject(result)) return false;
  const told = Object.keys(result).filter(
    (field) => field !== "__typename" && !isNothing(result[field]),
  );
  return told.length > 0 && told.every((field) => TELLS_OF_REFUSAL.test(field));
}

/** A payload names its error by type, where a failed query has a code. */
function payloadRefusalOf(result: unknown): AgentActivityOutcome {
  const error = isObject(result) ? result.error : null;
  if (!isObject(error)) return refusalOutcomeOf(null);
  return refusalOutcomeOf(
    CODE_OF_ERROR_TYPE.get(error.__typename),
    error.fields as FieldError[] | undefined,
  );
}

const CODE_OF_ERROR_TYPE = new Map<unknown, ApplicationErrorCode>([
  ["InvalidInputError", "INVALID_INPUT"],
  ["NotFoundError", "NOT_FOUND"],
]);

/** The payload fields that hold an error or the rows a bulk write left alone. */
const TELLS_OF_REFUSAL = /^(error$|refused|failed|skipped)/;

function isNothing(value: unknown): boolean {
  return value === null || value === false || (Array.isArray(value) && value.length === 0);
}

/** What a cut answer keeps: the error, and the ids of the records it names. */
function receiptOf(result: unknown): unknown {
  if (!isObject(result)) return null;
  return Object.fromEntries(
    Object.entries(result).flatMap(([field, value]) => {
      if (field === "error" || isIdName(field)) return [[field, firstRows(value)]];
      if (Array.isArray(value)) return [[field, firstRows(value.map(idsOf))]];
      return isObject(value) ? [[field, idsOf(value)]] : [];
    }),
  );
}

/** A row's own ids, or those of the records it holds when it has none. */
function idsOf(row: unknown): unknown {
  if (!isObject(row)) return null;
  const ownIds = directIdsOf(row);
  if (ownIds.length > 0) return Object.fromEntries(ownIds);
  return Object.fromEntries(
    Object.entries(row).flatMap(([field, record]) => {
      const ids = isObject(record) ? directIdsOf(record) : [];
      return ids.length > 0 ? [[field, Object.fromEntries(ids)]] : [];
    }),
  );
}

/** A record's `id` alone, or the ids it names when it has none. */
function directIdsOf(row: Record<string, unknown>): [string, unknown][] {
  if (typeof row.id === "string") return [["id", row.id]];
  return Object.entries(row).filter(([field, id]) => isIdName(field) && typeof id === "string");
}

function firstRows(value: unknown): unknown {
  return Array.isArray(value) ? value.slice(0, MAX_RECEIPT_ROWS) : value;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
