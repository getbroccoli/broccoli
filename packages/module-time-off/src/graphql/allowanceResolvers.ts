import DataLoader from "dataloader";
import { mutationPayload, type PerRequest, toEnum } from "@getbroccoli/sdk/graphql";

import type { Resolvers, ResolversTypes } from "./resolvers.gen";
import type { AllowanceService, CarryOverService, LeaveYearChange } from "../app";
import type { AllowanceChange } from "../domain";
import { toGraphqlTimeOffTypeRow } from "./graphqlValues";

/** A balance's history and changing it; merged into the module's resolvers. */
export function allowanceResolvers({
  allowances,
  carryOver,
  perRequest,
}: {
  allowances: AllowanceService;
  carryOver: CarryOverService;
  perRequest: PerRequest;
}) {
  const loaders = perRequest((context) => ({
    history: new DataLoader<string, AllowanceChange[] | null>(async (allowanceIds) => {
      const read = await allowances.readAllowanceHistory(context.getActor(), { allowanceIds });
      return allowanceIds.map((id) => read.get(id) ?? null);
    }),
  }));
  return {
    Query: {
      carriedOverDaysPreview: async (_parent, { input }, context) =>
        toGraphqlPreview(
          await carryOver.previewCarriedOverDays(context.getActor(), toCarriedOverDays(input)),
        ),
      openingBalancePreview: async (_parent, { input }, context) =>
        toGraphqlPreview(await carryOver.previewOpeningBalance(context.getActor(), input)),
    },
    TimeOffMutations: {
      adjustAllowance: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["AllowanceAdjustPayload"]>(
          async () => ({
            employeeTimeOffType: toGraphqlTimeOffTypeRow(
              await allowances.adjustAllowance(context.getActor(), input),
            ),
          }),
          ["INVALID_INPUT", "CONFLICT", "NOT_FOUND"],
        ),
      reverseAllowanceAdjustment: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["AllowanceAdjustPayload"]>(
          async () => ({
            employeeTimeOffType: toGraphqlTimeOffTypeRow(
              await allowances.reverseAdjustment(context.getActor(), input),
            ),
          }),
          ["INVALID_INPUT", "CONFLICT", "NOT_FOUND"],
        ),
      setCarriedOverDays: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["AllowanceAdjustPayload"]>(
          async () => ({
            employeeTimeOffType: toGraphqlTimeOffTypeRow(
              await carryOver.setCarriedOverDays(context.getActor(), toCarriedOverDays(input)),
            ),
          }),
          ["INVALID_INPUT", "CONFLICT", "NOT_FOUND"],
        ),
      setOpeningBalance: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["AllowanceAdjustPayload"]>(
          async () => ({
            employeeTimeOffType: toGraphqlTimeOffTypeRow(
              await carryOver.setOpeningBalance(context.getActor(), input),
            ),
          }),
          ["INVALID_INPUT", "CONFLICT", "NOT_FOUND"],
        ),
    },
    EmployeeTimeOffType: {
      // Only a balance from an allowance has an allowance id on its card.
      history: ({ allowanceId }, _args, context) =>
        allowanceId ? loaders(context).history.load(allowanceId) : null,
    },
    AllowanceChange: {
      cause: ({ cause }) => toEnum(cause),
      firstBookedDay: ({ bookedDays }) => bookedDays?.first ?? null,
      lastBookedDay: ({ bookedDays }) => bookedDays?.last ?? null,
    },
  } satisfies Resolvers;
}

/** The input as the service takes it: the leave year in lower case, no last day as null. */
function toCarriedOverDays<T extends ResolversTypes["CarriedOverDaysPreviewInput"]>(input: T) {
  return {
    ...input,
    leaveYear:
      input.leaveYear === "CURRENT_LEAVE_YEAR"
        ? ("current_leave_year" as const)
        : ("next_leave_year" as const),
    useBy: input.useBy ?? null,
  };
}

function toGraphqlPreview({ leaveYearStart, leaveYearEnd, before, after }: LeaveYearChange) {
  return {
    leaveYearStart,
    leaveYearEnd,
    remainingBefore: before.remaining,
    remainingAfter: after.remaining,
  };
}
