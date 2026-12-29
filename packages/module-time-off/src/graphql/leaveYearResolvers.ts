import type { CalendarDate } from "@getbroccoli/sdk/dates";
import type { PerRequest } from "@getbroccoli/sdk/graphql";

import type { LeaveYearBalance, OwnTimeOffRulesService, TimeOffService } from "../app";
import { toGraphqlType } from "./graphqlValues";
import { previewLoader } from "./previewLoader";
import type { Resolvers } from "./resolvers.gen";
import { toStoredRules } from "./storedRules";

/** Balances by leave year, around a change that is not made; merged into the module's resolvers. */
export function leaveYearResolvers(
  timeOff: TimeOffService,
  ownRules: OwnTimeOffRulesService,
  perRequest: PerRequest,
) {
  const leaveYears = perRequest((context) =>
    previewLoader<LeaveYearBalance[]>((input) => timeOff.readLeaveYears(context.getActor(), input)),
  );
  return {
    Query: {
      ownRulesPreview: (_parent, { input }, context) =>
        ownRules.previewOwnRules(context.getActor(), {
          ...input,
          rules: toStoredRules(input.rules),
        }),
    },
    EmployeeEmploymentTerms: {
      leaveYears: ({ employeeId, move, from }, args, context) =>
        leaveYears(context).load({
          employeeId,
          move,
          // The Date scalar has checked the argument.
          from: from ?? (args.from as CalendarDate | null | undefined) ?? undefined,
        }),
    },
    LeaveYearBalance: {
      timeOffType: ({ timeOffType }) => toGraphqlType(timeOffType),
    },
  } satisfies Resolvers;
}
