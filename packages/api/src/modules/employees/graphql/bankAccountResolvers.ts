import DataLoader from "dataloader";
import { mutationPayload } from "@getbroccoli/sdk/graphql";

import { perRequest, type Resolvers, type ResolversTypes } from "../../../core/graphql";
import type { BankAccountService, BankDetails } from "../app";

/** The employees resolvers plus a person's bank details, read in one batch per request, and saving them. */
export function withBankAccountResolvers(
  resolvers: Resolvers,
  bankAccounts: BankAccountService,
): Resolvers {
  const loaders = perRequest((context) => ({
    bankDetails: new DataLoader<string, BankDetails | null>(async (employeeIds) => {
      const found = await bankAccounts.readBankDetails(context.getActor(), employeeIds);
      return employeeIds.map((id) => found.get(id) ?? null);
    }),
  }));
  return {
    ...resolvers,
    Employee: {
      ...resolvers.Employee,
      bankDetails: ({ id }, _args, context) => loaders(context).bankDetails.load(id),
    },
    EmployeesMutations: {
      ...resolvers.EmployeesMutations,
      setBankAccount: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["EmployeeSetBankAccountPayload"]>(
          () =>
            bankAccounts.setBankAccount(context.getActor(), {
              id: input.id,
              account: input.account ?? null,
            }),
          ["INVALID_INPUT", "NOT_FOUND"],
        ),
    },
  };
}
