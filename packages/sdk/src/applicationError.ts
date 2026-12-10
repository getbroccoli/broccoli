export type ApplicationErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "INVALID_INPUT"
  /** An external service, such as Slack, refused or failed, or Broccoli is too busy to take this now: try again shortly. */
  | "UNAVAILABLE"
  /** The data is not in a state that allows this yet, such as a file still being read. */
  | "CONFLICT"
  /** Nothing the caller may see has this id. */
  | "NOT_FOUND";

/**
 * Why one input field was refused, such as
 * `{ field: "reference", code: "taken", message: "Another item has this reference." }`.
 */
export interface FieldError {
  field: string;
  code: string;
  /** What to do, in the person's words, shown under the field; without it the page shows a generic text by `code`. */
  message?: string;
}

/**
 * An expected failure of a use case. Unlike other errors, it reaches the API client
 * with its code and field errors.
 */
export class ApplicationError extends Error {
  readonly code: ApplicationErrorCode;
  readonly fieldErrors: FieldError[];

  constructor(code: ApplicationErrorCode, message: string, fieldErrors: FieldError[] = []) {
    super(message);
    this.name = "ApplicationError";
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

/** Refuses input with one field error per invalid field. */
export function invalidInput(fieldErrors: FieldError[]): ApplicationError {
  return new ApplicationError("INVALID_INPUT", "The input is invalid.", fieldErrors);
}
