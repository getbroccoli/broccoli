import { applicationErrorOf } from "@/apollo";
import { t } from "@/i18n";

/** Why a Studio mutation failed, in the words the owner reads: a refusal, Broccoli's message, or the generic line. */
export function mutationFailureText(state: {
  payloadError: { message: string } | null;
  error: Error | undefined;
}): string | null {
  if (isAuthorityRefusal(state.error)) return t("studio.ownerOnly");
  if (state.payloadError) return state.payloadError.message;
  return state.error ? t("studio.actionFailed") : null;
}

/** Whether Broccoli refused the caller itself, rather than the change it asked for. */
function isAuthorityRefusal(error: unknown): boolean {
  const code = applicationErrorOf(error)?.code;
  return code === "FORBIDDEN" || code === "UNAUTHENTICATED";
}
