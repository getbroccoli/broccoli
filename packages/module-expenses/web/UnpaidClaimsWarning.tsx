import { useQuery } from "@getbroccoli/web-sdk/data";
import { type PersonTabPerson, RemovalWarning } from "@getbroccoli/web-sdk/people";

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
  const count = data?.expenseClaims.edges.length ?? 0;
  const more = data?.expenseClaims.pageInfo.hasNextPage ? "+" : "";
  const unpaid =
    count > 0
      ? t(count === 1 ? "removal.unpaid.one" : "removal.unpaid", {
          firstName,
          count: `${count}${more}`,
        })
      : null;
  return (
    <RemovalWarning
      checking={t("removal.checking", { firstName })}
      loading={!data && !error}
      warning={error ? t("removal.failed", { firstName }) : unpaid}
    />
  );
}
