import { check, sql } from "@getbroccoli/sdk/db";

/** Carry-over only with an allowance, never below zero, and until a day that exists in every year. */
export function carryOverChecks(
  table: Record<
    "balance" | "carryOverMaxDays" | "carryOverExpiryMonth" | "carryOverExpiryDay",
    unknown
  >,
) {
  return [
    check(
      "time_off_policy_versions_carry_over_with_allowance",
      sql`${table.balance} = 'balance_from_allowance'
        or num_nonnulls(${table.carryOverMaxDays}, ${table.carryOverExpiryMonth}, ${table.carryOverExpiryDay}) = 0`,
    ),
    check(
      "time_off_policy_versions_carry_over_max_days_valid",
      sql`${table.carryOverMaxDays} >= 0`,
    ),
    check(
      "time_off_policy_versions_carry_over_expiry_both_or_neither",
      sql`(${table.carryOverExpiryMonth} is null) = (${table.carryOverExpiryDay} is null)`,
    ),
    check(
      "time_off_policy_versions_carry_over_expiry_valid",
      sql`${table.carryOverExpiryMonth} between 1 and 12 and ${table.carryOverExpiryDay} between 1 and
        case when ${table.carryOverExpiryMonth} = 2 then 28
          when ${table.carryOverExpiryMonth} in (4, 6, 9, 11) then 30 else 31 end`,
    ),
  ];
}
