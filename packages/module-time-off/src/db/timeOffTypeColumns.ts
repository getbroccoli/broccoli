import type { TimeOffType, TimeOffTypeIdentity } from "../domain";
import type { timeOffTypes } from "./timeOffTypesTable";

/** A type as the domain holds it, its default rules gathered from their columns. */
export function toTimeOffType({
  id,
  name,
  typeKey,
  unit,
  icon,
  colour,
  private: isPrivate,
  approvalProcessKey,
  defaultBalance,
  defaultEntitlementDays,
  defaultBankHolidays,
}: typeof timeOffTypes.$inferSelect): TimeOffType {
  return {
    id,
    name,
    approvalProcessKey,
    typeKey,
    unit,
    icon,
    colour,
    private: isPrivate,
    defaultRules: {
      balance: defaultBalance,
      entitlementDays: defaultEntitlementDays === null ? null : Number(defaultEntitlementDays),
      bankHolidays: defaultBankHolidays,
      // A type suggests no carry-over; a policy without its own carries nothing.
      carryOver: null,
    },
  };
}

/** The columns of a type's identity, its default rules spread over their own. */
export function timeOffTypeColumns<Identity extends Partial<TimeOffTypeIdentity>>({
  defaultRules,
  ...identity
}: Identity) {
  return {
    ...identity,
    ...(defaultRules && {
      defaultBalance: defaultRules.balance,
      defaultEntitlementDays:
        defaultRules.entitlementDays === null ? null : String(defaultRules.entitlementDays),
      defaultBankHolidays: defaultRules.bankHolidays,
    }),
  };
}
