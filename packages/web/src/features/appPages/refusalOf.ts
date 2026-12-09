import { CombinedGraphQLErrors } from "@apollo/client";

import { applicationErrorOf } from "@/apollo";
import { t } from "@/i18n";

/** The refusal's own message, or what to do when there is none to show. */
export function refusalOf(
  payloadError: { __typename?: string; message: string } | null,
  error: unknown,
): string | null {
  if (payloadError) {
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
