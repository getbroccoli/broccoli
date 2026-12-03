import type { GraphqlContext } from "@broccoli/sdk/graphql";
import type { Employees } from "@broccoli/sdk/employees";

import { mutationPayload, type Resolvers, type ResolversTypes } from "../../../core/graphql";
import type { OwnTimeOffRulesService } from "../app";
import { toStoredRules } from "./storedRules";

/** What the own-rules mutations call: the use cases, and the person read back for the payload. */
export interface OwnRulesServices {
  ownRules: OwnTimeOffRulesService;
  employees: Employees;
}

/** The time off mutations on a person's own rules, each answering with the person afterwards. */
export function ownRulesResolvers({ ownRules, employees }: OwnRulesServices) {
  const payload = (context: GraphqlContext, employeeId: string, change: () => Promise<void>) =>
    mutationPayload<ResolversTypes["TimeOffOwnRulesPayload"]>(async () => {
      await change();
      // The read keys the person by their canonical id, which the input may spell in uppercase.
      const [employee] = (await employees.read(context.getActor(), [employeeId])).values();
      return { employee: employee ?? null };
    }, ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"]);
  return {
    setOwnRules: (_parent, { input }, context) =>
      payload(context, input.employeeId, () =>
        ownRules.setOwnRules(context.getActor(), { ...input, rules: toStoredRules(input.rules) }),
      ),
    stopOffering: (_parent, { input }, context) =>
      payload(context, input.employeeId, () => ownRules.stopOffering(context.getActor(), input)),
    useTermsRules: (_parent, { input }, context) =>
      payload(context, input.employeeId, () => ownRules.useTermsRules(context.getActor(), input)),
    cancelOwnRulesChange: (_parent, { input }, context) =>
      payload(context, input.employeeId, () =>
        ownRules.cancelOwnRulesChange(context.getActor(), input),
      ),
  } satisfies Resolvers["TimeOffMutations"];
}
