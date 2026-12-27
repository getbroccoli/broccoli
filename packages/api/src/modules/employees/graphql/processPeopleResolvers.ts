import type { GraphqlContext } from "@getbroccoli/sdk/graphql";

import type { Resolvers } from "../../../core/graphql";
import type { EmployeeLoaders } from "./loaders";

/** The people of a process run: who it is about, and who holds its tasks. */
export function processPeopleResolvers(loaders: (context: GraphqlContext) => EmployeeLoaders) {
  return {
    ProcessRun: {
      subject: ({ subjectEmployeeId }, _args, context) =>
        subjectEmployeeId ? loaders(context).employee.load(subjectEmployeeId) : null,
    },
    ProcessRunTask: {
      assignee: ({ assigneeEmployeeId }, _args, context) =>
        loaders(context).employee.load(assigneeEmployeeId),
    },
    ProcessRunDeadlineChange: {
      assignee: ({ assigneeEmployeeId }, _args, context) =>
        loaders(context).employee.load(assigneeEmployeeId),
    },
  } satisfies Resolvers;
}
