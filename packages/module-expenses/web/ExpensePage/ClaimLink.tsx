import { Link } from "@getbroccoli/web-sdk/router";
import { type DataTableColumn } from "@getbroccoli/web-sdk/ui";

import { claimTitle } from "../expenseText";
import { t } from "../i18n";

type ClaimRef = { id: string; title?: string | null; submittedAt: string };

/** A claim's title, opening the claim. */
export function ClaimLink({ claim, inRow = false }: { claim: ClaimRef; inRow?: boolean }) {
  return (
    <Link
      to="/expenses/claims/$claimId"
      params={{ claimId: claim.id }}
      className={`wrap-anywhere hover:underline ${inRow ? "font-medium" : ""}`}
      onClick={inRow ? (event) => event.stopPropagation() : undefined}
    >
      {claimTitle(claim)}
    </Link>
  );
}

/** The claim column of a table whose rows open on click. */
export function claimColumn<Row extends ClaimRef>(): DataTableColumn<Row> {
  return {
    id: "claim",
    header: t("expenses.column.claim"),
    className: "min-w-32 whitespace-normal",
    cell: (row) => <ClaimLink claim={row} inRow />,
  };
}
