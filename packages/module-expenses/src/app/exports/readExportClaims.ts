import { ApplicationError } from "@getbroccoli/sdk";
import { dateInLondon } from "@getbroccoli/sdk/dates";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { claimRepository } from "../../db";
import { claimDisplayTitle, type ExportClaim } from "../../domain";
import type { ExpensesDependencies } from "../dependencies";
import { createExpensesHandle } from "./expensesHandle";

const UNSEEN_PERSON =
  "You can’t see everyone these claims pay. Ask an admin for access to them on People.";

/** These claims with what they pay, in the order asked for. */
export async function readExportClaims(
  deps: Pick<ExpensesDependencies, "orm" | "employees">,
  ctx: SecurityContext,
  claimIds: readonly string[],
): Promise<ExportClaim[]> {
  const [stored, lines] = await Promise.all([
    claimRepository(deps.orm).findByIds(claimIds),
    createExpensesHandle(deps).readClaimLines(ctx, claimIds),
  ]);
  const people = await deps.employees.read(ctx, [...new Set(stored.map((c) => c.employeeId))]);
  const claims = new Map(stored.map((claim) => [claim.id, claim]));
  // A line a limit cut to nothing pays nobody, and accounting apps refuse a line of zero.
  const linesOf = Map.groupBy(
    lines.filter(({ approved, amountMinor }) => approved && amountMinor > 0n),
    ({ claimId }) => claimId,
  );
  return claimIds.flatMap((id) => {
    const claim = claims.get(id);
    if (!claim) return [];
    const person = people.get(claim.employeeId);
    if (!person) throw new ApplicationError("CONFLICT", UNSEEN_PERSON);
    return {
      id,
      title: claimDisplayTitle(claim.title, claim.submittedAt),
      status: claim.status,
      currency: claim.totalCurrency,
      submittedOn: dateInLondon(claim.submittedAt),
      person: { id: person.id, firstName: person.firstName, lastName: person.lastName },
      lines: linesOf.get(id) ?? [],
    };
  });
}
