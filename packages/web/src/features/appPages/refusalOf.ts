import { CombinedGraphQLErrors } from "@apollo/client";

import { applicationErrorOf } from "@/apollo";
import { type PageFieldError } from "@/features/processes";
import { t } from "@/i18n";

/** The refusal's own message, or what to do when there is none to show. */
export function refusalOf(
  payloadError: { __typename?: string; message: string; fields?: readonly PageFieldError[] } | null,
  error: unknown,
  formFields: ReadonlySet<string>,
): string | null {
  if (payloadError) {
    // A field shows its own refusal, so the page adds a line only for what no field shows.
    if (
      payloadError.__typename === "InvalidInputError" &&
      allShownUnderFields(payloadError.fields ?? [], formFields)
    ) {
      return null;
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

/** Whether the page's forms show every refused field, each under itself. */
function allShownUnderFields(
  fields: readonly PageFieldError[],
  formFields: ReadonlySet<string>,
): boolean {
  return fields.length > 0 && fields.every(({ field }) => formFields.has(field));
}
