import type { ClaimSelection } from "../app";

import type { ExpenseClaimStatus } from "./resolvers.gen";

type GraphSelection = Omit<ClaimSelection, "statuses"> & {
  statuses?: readonly ExpenseClaimStatus[] | null;
};

/** The claims query's filters, with statuses in the form the service stores. Page args stay out. */
export function selectionOf(args: GraphSelection): ClaimSelection {
  return {
    statuses:
      args.statuses?.map((status) => status.toLowerCase() as Lowercase<typeof status>) ?? null,
    employeeIds: args.employeeIds,
    excludedEmployeeIds: args.excludedEmployeeIds,
    submittedFrom: args.submittedFrom,
    submittedTo: args.submittedTo,
    labelIds: args.labelIds,
    excludedLabelIds: args.excludedLabelIds,
    unlabelled: args.unlabelled,
    labelled: args.labelled,
  };
}
