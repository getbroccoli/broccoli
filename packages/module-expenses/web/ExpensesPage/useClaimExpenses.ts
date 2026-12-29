import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useNavigate } from "@getbroccoli/web-sdk/router";
import { toast } from "sonner";

import { ClaimExpensesDocument } from "../__generated__/graphql";
import { forgetExpenseLists } from "../cache";
import { failureText } from "../failureText";
import { t } from "../i18n";

/** Claims expenses as one claim, then opens My claims. A failed claim rejects and stays on the page. */
export function useClaimExpenses() {
  const navigate = useNavigate();
  const cache = useCache();
  const [mutate, { loading, error, payloadError }] = usePayloadMutation(ClaimExpensesDocument);
  const claim = async (expenseIds: string[], title: string | null) => {
    await mutate({ variables: { input: { expenseIds, title } } });
    forgetExpenseLists(cache, "approval");
    toast(t("expenses.claim.done"));
    void navigate({ to: "/expenses", search: { tab: "claims" }, ignoreBlocker: true });
  };
  return { claim, loading, failure: failureText({ payloadError, error }) };
}
