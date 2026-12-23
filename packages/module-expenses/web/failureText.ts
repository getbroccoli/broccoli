import { saveFailureText } from "./expenseText";
import { t } from "./i18n";

/** What `usePayloadMutation` says of a run that failed. */
type Outcome = {
  payloadError?: Parameters<typeof saveFailureText>[0];
  error?: unknown;
};

/** Why a change failed: the refusal, or that no answer came back; undefined when it did not fail. */
export function failureText({ payloadError, error }: Outcome): string | undefined {
  return saveFailureText(payloadError) ?? (error ? requestFailureText(error) : undefined);
}

/** The API's sentence for a request it refused; a request with no answer has only a browser's words. */
export function requestFailureText(error: unknown): string {
  return error instanceof Error && "errors" in error ? error.message : t("expenses.noAnswer");
}
