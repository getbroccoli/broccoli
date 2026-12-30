import { Link } from "@getbroccoli/web-sdk/router";

import { claimTitle } from "../expenseText";

type ClaimRef = { id: string; title?: string | null; submittedAt: string };

/** A claim's title, opening the claim. */
export function ClaimLink({ claim }: { claim: ClaimRef }) {
  return (
    <Link
      to="/expenses/claims/$claimId"
      params={{ claimId: claim.id }}
      className="wrap-anywhere hover:underline"
    >
      {claimTitle(claim)}
    </Link>
  );
}
