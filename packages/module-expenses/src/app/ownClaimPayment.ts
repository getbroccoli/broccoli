import { ApplicationError } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { StoredClaim } from "../db";
import { claimDisplayTitle } from "../domain";
import { CLAIM } from "./claimRecordType";
import type { ExpensesDependencies } from "./dependencies";
import { mayUpdateClaim } from "./payoutShared";

type Deps = Pick<ExpensesDependencies, "employees">;

/** Most colleagues a refusal names. */
const MAX_NAMED = 3;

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
  const payers = await colleaguesWhoPay(
    deps,
    ctx,
    tx,
    claims.map(({ employeeId }) => employeeId),
  );
  const own = claims.find(({ employeeId }) => payers.has(employeeId));
  if (!own) return;
  const named = await deps.employees.read(ctx, payers.get(own.employeeId)!);
  const names = [...named.values()].map(({ firstName, lastName }) => `${firstName} ${lastName}`);
  throw new ApplicationError(
    "CONFLICT",
    `“${claimDisplayTitle(own.title, own.submittedAt)}” is your own claim. ${whoCanPay(names)}`,
  );
}

/**
 * For each of these employees who is the caller, the colleagues who can pay their claims, by name.
 * Left out: everyone else, a caller who pays no claims, and one nobody else can pay.
 */
export async function colleaguesWhoPay(
  deps: Deps,
  ctx: SecurityContext,
  tx: Tx,
  employeeIds: readonly string[],
): Promise<Map<string, string[]>> {
  // Someone acting as a colleague is still themselves, so both people count as the caller.
  const callers = [ctx.user?.employeeId, ctx.actor?.employeeId];
  const own: string[] = [];
  for (const id of new Set(employeeIds)) {
    if (callers.includes(id) && (await mayUpdateClaim(ctx, id))) own.push(id);
  }
  if (own.length === 0) return new Map();
  const whoMay = await deps.employees
    .trusted(tx)
    .readWhoMay({ object: CLAIM, action: "update", employeeIds: own });
  return new Map(
    [...whoMay]
      .map(([id, people]) => [id, people.map((person) => person.id)] as const)
      .map(([id, ids]) => [id, ids.filter((payer) => !callers.includes(payer))] as const)
      .filter(([, ids]) => ids.length > 0),
  );
}

function whoCanPay(names: readonly string[]): string {
  if (names.length === 0) return "A colleague who pays claims has to mark it paid.";
  const more = names.length - MAX_NAMED;
  const shown = [...names.slice(0, MAX_NAMED), ...(more > 0 ? [`${more} more`] : [])];
  return `${ANY_OF.format(shown)} can mark it paid.`;
}

const ANY_OF = new Intl.ListFormat("en-GB", { type: "disjunction" });
