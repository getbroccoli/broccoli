import { type GraphqlContext, mutationPayload, toEnum } from "@broccoli/sdk/graphql";
import type { BankHolidayCalendar } from "@broccoli/sdk/bankHolidays";

import type { Resolvers, ResolversTypes } from "../../../core/graphql";
import type {
  DepartmentService,
  EmployeeInviteService,
  EmployeeManagerService,
  EmployeePermissionService,
  EmployeeReadService,
  EmployeeService,
  EmployeeTermsService,
  EmployeeWorkingPatternService,
  LocationService,
  OwnWorkingWeekService,
  TermsPublishService,
  TermsService,
  WorkingPatternService,
} from "../app";
import { avatarUrl } from "../http";
import { employmentTermsResolvers } from "./employmentTermsResolvers";
import { WEEK_FIELDS } from "./weekFields";
import { DEFAULT_TERMS, type EmployeeLoaders } from "./loaders";
import { termsPublishResolvers } from "./termsPublishResolvers";
import { parseAskedEmployeeIds } from "../domain";

export function createResolvers(
  services: EmployeeService &
    DepartmentService &
    EmployeeReadService &
    EmployeeManagerService &
    EmployeePermissionService &
    LocationService &
    TermsService &
    WorkingPatternService &
    EmployeeWorkingPatternService &
    EmployeeTermsService &
    OwnWorkingWeekService &
    TermsPublishService,
  invites: EmployeeInviteService,
  /** The request's loaders, from `employeeLoaders`. */
  loaders: (context: GraphqlContext) => EmployeeLoaders,
): Resolvers {
  const terms = employmentTermsResolvers(services);
  const publishing = termsPublishResolvers(services);
  return {
    Query: {
      locations: (_parent, _args, context) => services.listLocations(context.getActor()),
      departments: (_parent, _args, context) => services.listDepartments(context.getActor()),
      moduleProfiles: (_parent, _args, context) => services.readModuleProfiles(context.getActor()),
      employee: (_parent, { id }, context) => services.readEmployee(context.getActor(), id),
      employeesByIds: async (_parent, { ids }, context) => {
        const { employee } = loaders(context);
        const found = await Promise.all(parseAskedEmployeeIds(ids).map((id) => employee.load(id)));
        return found.filter((person) => person !== null);
      },
      employees: (_parent, { first, after, orderBy, filter }, context) =>
        services.listEmployees(context.getActor(), {
          first: first ?? undefined,
          after,
          orderBy,
          filter,
        }),
      allTerms: (_parent, _args, context) => services.listTerms(context.getActor()),
      terms: (_parent, { id }, context) => services.readTerms(context.getActor(), id),
      ...terms.Query,
    },
    Task: {
      // The assignee's deletion deletes the task, so the assignee is always there.
      assignee: async ({ assigneeEmployeeId }, _args, context) =>
        (await loaders(context).employee.load(assigneeEmployeeId))!,
      askedBy: ({ askedByEmployeeId }, _args, context) =>
        askedByEmployeeId ? loaders(context).employee.load(askedByEmployeeId) : null,
      subject: ({ subjectEmployeeId }, _args, context) =>
        subjectEmployeeId ? loaders(context).employee.load(subjectEmployeeId) : null,
      doneBy: ({ doneByEmployeeId }, _args, context) =>
        doneByEmployeeId ? loaders(context).employee.load(doneByEmployeeId) : null,
    },
    ProcessRunOutcome: {
      decidedBy: ({ byEmployeeId }, _args, context) =>
        byEmployeeId ? loaders(context).employee.load(byEmployeeId) : null,
    },
    Location: {
      // Never null: deleting terms gives their locations none, which reads as the default terms.
      terms: async ({ termsId }, _args, context) =>
        (await loaders(context).terms.load(termsId ?? DEFAULT_TERMS))!,
    },
    Terms: {
      ...publishing.Terms,
      locations: async ({ locations }, _args, context) => {
        const loaded = await Promise.all(
          locations.map(({ id }) => loaders(context).location.load(id)),
        );
        // A location deleted since the terms were read is left out.
        return loaded.filter((location) => location !== null);
      },
      deleteBlocker: ({ deleteBlocker }) => deleteBlocker && toEnum(deleteBlocker),
      // shortcut: one query per terms; batch it when a list selects history.
      history: (terms, { first, after }, context) =>
        services.readTermsHistory(context.getActor(), terms.id, {
          first: first ?? undefined,
          after,
        }),
      workingWeek: ({ workingWeek }) =>
        workingWeek.map(({ id, startDate, endDate, version }) => ({
          ...version,
          id,
          startDate,
          endDate,
        })),
    },
    PersonWorkingWeek: {
      source: ({ source }) => toEnum(source),
      week: ({ startDate, endDate, version }) => ({ ...version, startDate, endDate }),
    },
    UnpublishedWorkingWeek: WEEK_FIELDS,
    WorkingWeekVersion: WEEK_FIELDS,
    Mutation: {
      employees: () => ({}),
    },
    EmployeesMutations: {
      ...terms.EmployeesMutations,
      ...publishing.EmployeesMutations,
      create: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["EmployeeCreatePayload"]>(
          async () => ({ employee: await services.createEmployee(context.getActor(), input) }),
          ["INVALID_INPUT"],
        ),
      update: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["EmployeeUpdatePayload"]>(
          () => services.updateEmployee(context.getActor(), input),
          ["INVALID_INPUT", "NOT_FOUND"],
        ),
      delete: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["EmployeeDeletePayload"]>(
          () => services.deleteEmployee(context.getActor(), input),
          ["INVALID_INPUT", "NOT_FOUND"],
        ),
      setManagers: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["EmployeeSetManagersPayload"]>(
          () =>
            services.setManagers(context.getActor(), {
              employeeIds: input.employeeIds,
              managerId: input.managerId ?? null,
            }),
          ["INVALID_INPUT", "NOT_FOUND"],
        ),
      setPermissionProfiles: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["EmployeeUpdatePayload"]>(
          () => services.setPermissionProfiles(context.getActor(), input),
          ["INVALID_INPUT", "NOT_FOUND"],
        ),
      invite: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["InviteSendPayload"]>(async () => {
          const sent = await invites.send(
            context.getActor(),
            { ...input, delivery: input.delivery && DELIVERY_INPUTS[input.delivery] },
            await context.publicOrigin(),
          );
          return {
            invites: sent.map((invite) => ({ ...invite, delivery: DELIVERIES[invite.delivery] })),
          };
        }, ["INVALID_INPUT", "NOT_FOUND", "CONFLICT"]),
      cancelInvite: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["InviteCancelPayload"]>(
          () => invites.cancel(context.getActor(), input),
          ["NOT_FOUND"],
        ),
      createLocation: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["LocationCreatePayload"]>(async () => {
          const { id } = await services.createLocation(context.getActor(), input);
          return { location: await loaders(context).location.load(id) };
        }, ["INVALID_INPUT"]),
      updateLocation: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["LocationUpdatePayload"]>(async () => {
          const { id } = await services.updateLocation(context.getActor(), input);
          return { location: await loaders(context).location.load(id) };
        }, ["INVALID_INPUT", "NOT_FOUND"]),
      deleteLocation: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["LocationDeletePayload"]>(
          () => services.deleteLocation(context.getActor(), input),
          ["NOT_FOUND", "CONFLICT"],
        ),
      createDepartment: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["DepartmentCreatePayload"]>(async () => {
          const { id } = await services.createDepartment(context.getActor(), input);
          return { department: await loaders(context).department.load(id) };
        }, ["INVALID_INPUT"]),
      updateDepartment: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["DepartmentUpdatePayload"]>(async () => {
          const { id } = await services.updateDepartment(context.getActor(), input);
          return { department: await loaders(context).department.load(id) };
        }, ["INVALID_INPUT", "NOT_FOUND"]),
      deleteDepartment: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["DepartmentDeletePayload"]>(
          () => services.deleteDepartment(context.getActor(), input),
          ["NOT_FOUND", "CONFLICT"],
        ),
      createTerms: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["TermsCreatePayload"]>(
          async () => ({
            terms: await services.createTerms(context.getActor(), {
              name: input.name,
              bankHolidayCalendar: input.bankHolidayCalendar.toLowerCase() as BankHolidayCalendar,
            }),
          }),
          ["INVALID_INPUT"],
        ),
      updateTerms: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["TermsUpdatePayload"]>(
          async () => ({ terms: await services.updateTerms(context.getActor(), input) }),
          ["INVALID_INPUT", "NOT_FOUND"],
        ),
      deleteTerms: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["TermsDeletePayload"]>(
          () => services.deleteTerms(context.getActor(), input),
          ["NOT_FOUND", "CONFLICT"],
        ),
      saveWorkingPattern: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["WorkingPatternSavePayload"]>(
          async () => ({
            workingWeek: await services.saveWorkingPattern(context.getActor(), {
              termsId: input.termsId,
              minutes: [
                input.mondayMinutes,
                input.tuesdayMinutes,
                input.wednesdayMinutes,
                input.thursdayMinutes,
                input.fridayMinutes,
                input.saturdayMinutes,
                input.sundayMinutes,
              ],
              bankHolidayCalendar: input.bankHolidayCalendar.toLowerCase(),
            }),
          }),
          ["INVALID_INPUT"],
        ),
      discardWorkingPattern: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["WorkingPatternDiscardPayload"]>(async () => {
          await services.discardWorkingPattern(context.getActor(), input);
          return { discardedVersionId: input.versionId };
        }, ["NOT_FOUND"]),
      cancelWorkingPatternChange: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["WorkingPatternCancelChangePayload"]>(async () => {
          await services.cancelWorkingPatternChange(context.getActor(), input);
          return { cancelledAssignmentId: input.assignmentId };
        }, ["NOT_FOUND", "CONFLICT"]),
    },
    Setup: {
      // The setup holder previews setup's invites before the owner exists.
      inviteDelivery: async (_setup, _args, { security }) =>
        security?.isSetupHolder || security?.can("MANAGE_WORKSPACE")
          ? DELIVERIES[await invites.delivery(security)]
          : null,
    },
    User: {
      employee: (_user, _args, context) => services.readMyEmployee(context.getActor()),
      actingAs: (_user, _args, context) => {
        const actor = context.getActor();
        return actor.actor ? services.readMyEmployee(actor) : null;
      },
    },
    Employee: {
      avatarUrl: ({ avatarFileId }) => avatarFileId && avatarUrl(avatarFileId),
      startDate: (employee, _args, context) => loaders(context).startDate.load(employee.id),
      fields: (employee, _args, context) => loaders(context).fields.load(employee.id),
      managerId: async (employee, _args, context) =>
        (await loaders(context).manager.load(employee.id))?.id ?? null,
      manager: (employee, _args, context) => loaders(context).manager.load(employee.id),
      location: ({ locationId }, _args, context) =>
        locationId ? loaders(context).location.load(locationId) : null,
      canActAs: (employee, _args, context) => loaders(context).actable.load(employee.id),
      permissionProfiles: (employee, _args, context) =>
        loaders(context).permissionProfiles.load(employee.id),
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
    },
  };
}

const DELIVERIES = { sent_by_email: "SENT_BY_EMAIL", copied_by_owner: "COPIED_BY_OWNER" } as const;
const DELIVERY_INPUTS = {
  SENT_BY_EMAIL: "sent_by_email",
  COPIED_BY_OWNER: "copied_by_owner",
} as const;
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
