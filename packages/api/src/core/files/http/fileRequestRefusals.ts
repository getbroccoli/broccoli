import type express from "express";
import { ApplicationError } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";

/** How a refused file request answers: its status and its sentence. */
export type FileRequestRefusalAnswers<Reason extends string> = Record<
  Reason,
  readonly [number, string]
>;

/** A file request's refusal: its reason, the refused input field and a replacing sentence. */
export interface FileRequestRefusal<Reason extends string = string> {
  reason: Reason;
  /** The refused input field, when one input field was. */
  field?: string;
  /** Replaces the reason's sentence, such as for a resource the route hides. */
  message?: string;
}

/** What a file route's refusals answer and how. */
export interface FileRequestRefusalSettings<Reason extends string> {
  answers: FileRequestRefusalAnswers<Reason>;
  /** The line a refusal logs, naming the reason alone. */
  logMessage: string;
  /** Whether an answer names the refused input field; a client that never reads it leaves it out. */
  namesField: boolean;
}

/** A file route's refusals: answering one and the route's error handler. */
export interface FileRequestRefusals<Reason extends string> {
  /** Answers `{ error, code }`, with the refused field when the route names it, and logs the refusal. */
  refuse: (
    response: express.Response,
    logger: Logger,
    reason: Reason,
    options?: { field?: string; message?: string },
  ) => void;
  /** Answers the route's refusals and hands every other failure to `unexpected`. */
  errorHandler: (
    logger: Logger,
    unexpected: express.ErrorRequestHandler,
  ) => express.ErrorRequestHandler;
}

/** Why each application failure a file route meets answers with one of its refusals. */
const APPLICATION_REFUSALS = {
  UNAUTHENTICATED: "unauthenticated",
  FORBIDDEN: "forbidden",
  NOT_FOUND: "not_found",
} as const;

export function fileRequestRefusals<Reason extends string>({
  answers,
  logMessage,
  namesField,
}: FileRequestRefusalSettings<Reason>): FileRequestRefusals<Reason> {
  const refuse: FileRequestRefusals<Reason>["refuse"] = (
    response,
    logger,
    reason,
    { field, message } = {},
  ) => {
    const [status, sentence] = answers[reason];
    const refusedField = namesField ? field : undefined;
    logger.warn({ reason, ...(refusedField !== undefined && { field: refusedField }) }, logMessage);
    response.status(status).json({
      error: message ?? sentence,
      code: reason,
      ...(refusedField !== undefined && { field: refusedField }),
    });
  };
  return {
    refuse,
    errorHandler: (logger, unexpected) => (error, request, response, next) => {
      if (response.headersSent) {
        next(error);
        return;
      }
      const refusal = refusalOf(error, answers);
      if (!refusal) {
        unexpected(error, request, response, next);
        return;
      }
      refuse(response, logger, refusal.reason, refusal);
    },
  };
}

/**
 * The refusal this failure maps to, or null for one the route does not answer: a field error names
 * its field, an application failure its own reason, and a refusal of its own its code.
 */
function refusalOf<Reason extends string>(
  error: unknown,
  answers: FileRequestRefusalAnswers<Reason>,
): FileRequestRefusal<Reason> | null {
  if (error instanceof ApplicationError) {
    if (error.code === "INVALID_INPUT") {
      const fieldError = error.fieldErrors[0];
      return fieldError && isReason(fieldError.code, answers)
        ? { reason: fieldError.code, field: fieldError.field }
        : null;
    }
    const reason = APPLICATION_REFUSALS[error.code as keyof typeof APPLICATION_REFUSALS];
    return reason && isReason(reason, answers) ? { reason } : null;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && isReason(code, answers) ? { reason: code } : null;
}

function isReason<Reason extends string>(
  code: string,
  answers: FileRequestRefusalAnswers<Reason>,
): code is Reason {
  return code in answers;
}
