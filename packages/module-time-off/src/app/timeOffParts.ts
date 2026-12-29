import { z } from "zod";
import { invalidInput } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { TimeOffService } from "./timeOffService";

type Parts = Pick<TimeOffService, "turnOnTimeOff" | "lockPolicies" | "resetTimeOff">;

/** What time off adds to finishing setup, the demo company and a workspace reset. */
export function timeOffAppParts(timeOff: Parts) {
  return {
    /** Turns time off on as setup finishes, with the owner's choice on Company defaults. */
    setup: {
      key: "timeOff",
      prepare(choice: unknown) {
        const parsed = CHOICE.safeParse(choice);
        if (!parsed.success) throw invalidInput([{ field: "timeOff", code: "invalid" }]);
        const input = withLowerCaseKeys(parsed.data);
        return async (ctx: SecurityContext, tx: Tx) => {
          await timeOff.turnOnTimeOff(ctx, tx, input);
        };
      },
    },
    /** Turns time off on for the demo company as an owner would: everyone on England and Wales terms. */
    demo: {
      fill: async (ctx: SecurityContext, tx: Tx) => {
        await timeOff.turnOnTimeOff(ctx, tx, DEMO_CHOICE);
      },
    },
    /** Holds the policies first, as turning time off on does, then clears time off once the people are gone. */
    reset: { lock: timeOff.lockPolicies, reset: timeOff.resetTimeOff },
  };
}

/**
 * The owner's choice, with its keys in GraphQL's capitals or the sign-up's lower case; shapes
 * only: turning time off on checks the values.
 */
const CHOICE = z.object({
  terms: z.array(
    z.object({
      bankHolidayCalendar: z.string(),
      workingWeek: z.string(),
      annualLeavePolicyKey: z.string(),
    }),
  ),
  locationTerms: z.array(z.object({ locationName: z.string(), bankHolidayCalendar: z.string() })),
  defaultBankHolidayCalendar: z.string().nullish(),
});

const DEMO_CHOICE = {
  terms: [
    {
      bankHolidayCalendar: "GB-ENG",
      workingWeek: "monday_to_friday_7_5_hours",
      annualLeavePolicyKey: "uk_statutory_minimum",
    },
  ],
  locationTerms: [],
};

/** The choice as turning time off on takes it: its keys in lower case, calendars as they are. */
function withLowerCaseKeys({
  terms,
  defaultBankHolidayCalendar,
  ...choice
}: z.infer<typeof CHOICE>) {
  return {
    ...choice,
    terms: terms.map(({ bankHolidayCalendar, workingWeek, annualLeavePolicyKey }) => ({
      bankHolidayCalendar,
      workingWeek: workingWeek.toLowerCase(),
      annualLeavePolicyKey: annualLeavePolicyKey.toLowerCase(),
    })),
    defaultBankHolidayCalendar: defaultBankHolidayCalendar ?? undefined,
  };
}
