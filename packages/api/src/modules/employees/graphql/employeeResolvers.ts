import type { GraphqlContext } from "@getbroccoli/sdk/graphql";

import type { Resolvers } from "../../../core/graphql";
import type { EmployeeReadService } from "../app";
import { avatarUrl } from "../http";
import type { EmployeeLoaders } from "./loaders";

/** An employee's related records and what the caller may do, every related read batched for a list. */
export function employeeResolvers(
  services: EmployeeReadService,
  loaders: (context: GraphqlContext) => EmployeeLoaders,
): NonNullable<Resolvers["Employee"]> {
  return {
    avatarUrl: ({ avatarFileId }) => avatarFileId && avatarUrl(avatarFileId),
    startDate: (employee, _args, context) => loaders(context).startDate.load(employee.id),
    endDate: (employee, _args, context) => loaders(context).endDate.load(employee.id),
    fields: (employee, _args, context) => loaders(context).fields.load(employee.id),
    managerId: async (employee, _args, context) =>
      (await loaders(context).manager.load(employee.id))?.id ?? null,
    manager: (employee, _args, context) => loaders(context).manager.load(employee.id),
    location: ({ locationId }, _args, context) =>
      locationId ? loaders(context).location.load(locationId) : null,
    department: ({ departmentId }, _args, context) =>
      departmentId ? loaders(context).department.load(departmentId) : null,
    canActAs: (employee, _args, context) => loaders(context).actable.load(employee.id),
    permissionProfiles: (employee, _args, context) =>
      loaders(context).permissionProfiles.load(employee.id),
    permissionProfileGiven: (employee, { profile }, context) =>
      loaders(context).profileGiven.load({ profile, employeeId: employee.id }),
    permissionTest: (employee, _args, context) => loaders(context).permissionTest.load(employee.id),
    canCreate: async (employee, { recordType }, context) =>
      PERMITS[await loaders(context).createMode.load({ recordType, employeeId: employee.id })],
    signInStatus: async (employee, _args, context) => {
      if (!context.getActor().can("MANAGE_WORKSPACE")) {
        return null;
      }
      const status = await loaders(context).signInStatus.load(employee.id);
      return status && { ...status, state: SIGN_IN_STATES[status.state] };
    },
    employmentTerms: (employee, _args, context) =>
      loaders(context).employmentTerms.load(employee.id),
    // shortcut: one query per employee; batch it when a list selects history.
    history: (employee, { first, after }, context) =>
      services.readEmployeeHistory(context.getActor(), employee.id, {
        first: first ?? undefined,
        after,
      }),
  };
}

const SIGN_IN_STATES = {
  not_invited: "NOT_INVITED",
  pending: "PENDING",
  joined: "JOINED",
} as const;

/** A write mode as the API names it. */
const PERMITS = {
  direct: "ALLOWED",
  request: "ALLOWED_WITH_APPROVAL",
  refused: "NOT_ALLOWED",
} as const;

/** A department group's department, null for the employees in none. */
export function departmentGroupResolvers(
  loaders: (context: GraphqlContext) => EmployeeLoaders,
): NonNullable<Resolvers["EmployeeDepartmentGroup"]> {
  return {
    department: ({ departmentId }, _args, context) =>
      departmentId ? loaders(context).department.load(departmentId) : null,
  };
}
