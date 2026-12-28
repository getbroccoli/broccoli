import { ApplicationError } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { StoredClaim } from "../db";
import { claimDisplayTitle, nameList } from "../domain";
import { CLAIM } from "./claimRecordType";
import type { ExpensesDependencies } from "./dependencies";

type Deps = Pick<ExpensesDependencies, "employees">;

/**
 * CONFLICT when a claim is the caller's own and a colleague can pay it: nobody pays themselves
 * unless they are the only one who can pay.
 */
export async function refuseOwnClaim(
  deps: Deps,
  ctx: SecurityContext,
  tx: Tx,
  claims: readonly StoredClaim[],
): Promise<void> {
  const [own] = await ownClaimRefusals(deps, ctx, tx, claims);
  if (own) throw new ApplicationError("CONFLICT", own.message);
}

/** The claims `refuseOwnClaim` refuses, each with the sentence that says who can pay it. */
export async function ownClaimRefusals(
  deps: Deps,
  ctx: SecurityContext,
  tx: Tx,
  claims: readonly StoredClaim[],
): Promise<{ claimId: string; message: string }[]> {
  const payers = await colleaguesWhoPay(
    deps,
    ctx,
    tx,
    claims.map(({ employeeId }) => employeeId),
  );
  const named = await deps.employees.read(ctx, [...payers.values()].flat());
  return claims
    .filter(({ employeeId }) => payers.has(employeeId))
    .map(({ id, employeeId, title, submittedAt }) => {
      const names = payers
        .get(employeeId)!
        .flatMap((payerId) => named.get(payerId) ?? [])
        .map(({ firstName, lastName }) => `${firstName} ${lastName}`);
      return {
        claimId: id,
        message: `“${claimDisplayTitle(title, submittedAt)}” is your own claim. ${whoCanPay(names)}`,
      };
    });
}

/**
 * For each of these employees who is the caller, the colleagues who can pay their claims, by name.
 * Left out: everyone else, and a caller nobody else can pay.
 */
export async function colleaguesWhoPay(
  deps: Deps,
  ctx: SecurityContext,
  tx: Tx,
  employeeIds: readonly string[],
): Promise<Map<string, string[]>> {
  // Someone acting as a colleague is still themselves, so both people count as the caller.
  const callers = [ctx.user?.employeeId, ctx.actor?.employeeId];
  const own = [...new Set(employeeIds)].filter((id) => callers.includes(id));
  if (own.length === 0) return new Map();
  const whoMay = await deps.employees
    .trusted(tx)
    .readWhoMay({ object: CLAIM, action: "update", employeeIds: own });
  return new Map(
    [...whoMay]
      .map(([id, people]) => [id, people.map((p) => p.id).filter((payer) => payer !== id)] as const)
      .filter(([, ids]) => ids.length > 0),
  );
}

function whoCanPay(names: readonly string[]): string {
  if (names.length === 0) return "A colleague who pays claims has to mark it paid.";
  return `${nameList(names, "disjunction")} can mark it paid.`;
}
