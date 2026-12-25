import { useQuery } from "@getbroccoli/web-sdk/data";
import { type PersonTabPerson, RemovalWarning } from "@getbroccoli/web-sdk/people";

import { HeldAssetsDocument } from "./__generated__/graphql";
import { t } from "./i18n";

/** Says how many assets a person about to be removed still holds; nothing when they hold none. */
export function HeldAssetsWarning({ employee }: { employee: PersonTabPerson }) {
  const { firstName } = employee;
  const { data, error } = useQuery(HeldAssetsDocument, {
    variables: { holder: employee.id },
    // Assets may have been taken back since the dialog last opened.
    fetchPolicy: "network-only",
  });
  const count = data?.records.totalCount ?? 0;
  const held =
    count > 0
      ? t(count === 1 ? "removal.holds.one" : "removal.holds", { firstName, count: String(count) })
      : null;
  return (
    <RemovalWarning
      checking={t("removal.checking", { firstName })}
      loading={!data && !error}
      warning={error ? t("removal.failed", { firstName }) : held}
    />
  );
}
