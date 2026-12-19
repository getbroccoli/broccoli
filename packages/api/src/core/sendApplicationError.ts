import type express from "express";
import { ApplicationError } from "@getbroccoli/sdk";

export const HTTP_STATUS_OF = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  INVALID_INPUT: 400,
  UNAVAILABLE: 503,
  CONFLICT: 409,
  NOT_FOUND: 404,
} as const;

/**
 * Answers an HTTP route's expected failure with its status, and invalid input with
 * its field errors; anything else is rethrown for Express's error handler.
 */
export function sendApplicationError(error: unknown, response: express.Response): void {
  if (!(error instanceof ApplicationError)) {
    throw error;
  }
  const status = HTTP_STATUS_OF[error.code];
  if (error.code === "INVALID_INPUT") {
    response.status(status).json({ code: error.code, fieldErrors: error.fieldErrors });
    return;
  }
  response.sendStatus(status);
}
