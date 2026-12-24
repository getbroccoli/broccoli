import { useQuery } from "@getbroccoli/web-sdk/data";
import type { PersonTabPerson } from "@getbroccoli/web-sdk/people";
import { Warning } from "@phosphor-icons/react";

import { UnpaidClaimsDocument } from "./__generated__/graphql";
import { t } from "./i18n";

/** Says how many claims a person about to be removed still waits for; nothing when there are none. */
export function UnpaidClaimsWarning({ employee }: { employee: PersonTabPerson }) {
  const { firstName } = employee;
  const { data, error } = useQuery(UnpaidClaimsDocument, {
    variables: { employeeId: employee.id },
    // Claims may have been paid since the dialog last opened.
    fetchPolicy: "network-only",
  });
  if (!data && !error) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t("removal.checking", { firstName })}
      </p>
    );
  }
  const count = data?.expenseClaims.edges.length ?? 0;
  const more = data?.expenseClaims.pageInfo.hasNextPage ? "+" : "";
  if (!error && count === 0) return null;
  return (
    <p
      role="status"
      className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
    >
      <Warning aria-hidden className="mt-0.5 size-4 shrink-0" />
      {error
        ? t("removal.failed", { firstName })
        : t(count === 1 ? "removal.unpaid.one" : "removal.unpaid", {
            firstName,
            count: `${count}${more}`,
          })}
    </p>
  );
}
