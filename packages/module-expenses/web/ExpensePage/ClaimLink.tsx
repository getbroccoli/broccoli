import { Link } from "@getbroccoli/web-sdk/router";

import { claimTitle } from "../expenseText";

type Props = { claim: { id: string; title?: string | null; submittedAt: string } };

/** A claim's title, opening the claim. */
export function ClaimLink({ claim }: Props) {
  return (
    <Link to="/expenses/claims/$claimId" params={{ claimId: claim.id }} className="hover:underline">
      {claimTitle(claim)}
    </Link>
  );
}
