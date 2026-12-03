import { z } from "zod";

import { invalidInput } from "../../../core/applicationError";
import type { Tx } from "../../../core/db";
import type { SecurityContext } from "../../../core/security";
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
        const input = lowerCased(parsed.data);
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
 * The owner's choice, with its values in GraphQL's capitals or the sign-up's lower case; shapes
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
      bankHolidayCalendar: "england_and_wales",
      workingWeek: "monday_to_friday_7_5_hours",
      annualLeavePolicyKey: "uk_statutory_minimum",
    },
  ],
  locationTerms: [],
};

/** The choice as turning time off on takes it: its values in lower case. */
function lowerCased({ terms, locationTerms, defaultBankHolidayCalendar }: z.infer<typeof CHOICE>) {
  return {
    terms: terms.map(({ bankHolidayCalendar, workingWeek, annualLeavePolicyKey }) => ({
      bankHolidayCalendar: bankHolidayCalendar.toLowerCase(),
      workingWeek: workingWeek.toLowerCase(),
      annualLeavePolicyKey: annualLeavePolicyKey.toLowerCase(),
    })),
    locationTerms: locationTerms.map(({ locationName, bankHolidayCalendar }) => ({
      locationName,
      bankHolidayCalendar: bankHolidayCalendar.toLowerCase(),
    })),
    defaultBankHolidayCalendar: defaultBankHolidayCalendar?.toLowerCase(),
  };
}
