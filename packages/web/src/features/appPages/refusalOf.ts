import { CombinedGraphQLErrors } from "@apollo/client";
import { PayloadFailure } from "@getbroccoli/web-sdk/data";

import { applicationErrorOf } from "@/apollo";
import {
  fieldErrorText,
  NO_FIELD_ERRORS,
  type PageFieldError,
  type TrackedCallOutcome,
} from "@/features/processes";
import { t } from "@/i18n";

/** The refusal's own message, or what to do when there is none to show. */
export function refusalOf(
  payloadError: { __typename?: string; message: string; fields?: readonly PageFieldError[] } | null,
  error: unknown,
  formFields: ReadonlySet<string>,
): string | null {
  if (payloadError) {
    // A field shows its own refusal, so the page adds a line only for what no field shows.
    if (payloadError.__typename === "InvalidInputError" && payloadError.fields?.length) {
      const hidden = payloadError.fields.filter(({ field }) => !formFields.has(field));
      return hidden.length ? hidden.map((field) => fieldErrorText(field)).join(" ") : null;
    }
    const usable = payloadError.__typename !== "InvalidInputError" || payloadError.message.trim();
    return usable ? payloadError.message : t("appPages.checkValues");
  }
  if (!error) return null;
  const code = applicationErrorOf(error)?.code;
  if ((code === "FORBIDDEN" || code === "UNAUTHENTICATED") && CombinedGraphQLErrors.is(error)) {
    return error.errors[0]?.message ?? t("appPages.saveFailed");
  }
  return t("appPages.saveFailed");
}

/**
 * Splits a refusal's field errors into those the submitted form still shows under them and those its
 * surface must say in its alert, so a field another form shows never hides a refusal.
 */
export function partitionFieldErrors(
  errors: readonly PageFieldError[],
  submittedForm: object | null,
  mounted: readonly MountedField[],
): { inline: PageFieldError[]; alert: PageFieldError[] } {
  const shown = (field: string) =>
    submittedForm !== null &&
    mounted.some((input) => input.form === submittedForm && input.field === field);
  return {
    inline: errors.filter(({ field }) => shown(field)),
    alert: errors.filter(({ field }) => !shown(field)),
  };
}

/** A tracked call's refusal: what its form or saved field can show, and what its alert must say. */
export function refusedOutcome(
  error: unknown,
  submittedForm: object | null,
  mounted: readonly MountedField[],
  field?: string,
): TrackedCallOutcome {
  const payloadError =
    error instanceof PayloadFailure ? (error.payloadError as PayloadError) : null;
  const refused =
    payloadError?.__typename === "InvalidInputError"
      ? (payloadError.fields ?? NO_FIELD_ERRORS)
      : NO_FIELD_ERRORS;
  const inline =
    field === undefined
      ? partitionFieldErrors(refused, submittedForm, mounted).inline
      : refused.filter((error) => error.field === field);
  const reason = refusalOf(
    payloadError,
    payloadError ? null : error,
    new Set(inline.map(({ field }) => field)),
  );
  return {
    status: "refused",
    reason: reason ?? t("appPages.saveFailed"),
    fieldErrors: inline,
    alert: refused.length > inline.length || (field === undefined && refused.length === 0),
  };
}

type PayloadError = {
  __typename: string;
  message: string;
  fields?: readonly PageFieldError[];
};

type MountedField = { form: object; field: string };
