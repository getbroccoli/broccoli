import { ApplicationError } from "@getbroccoli/sdk";
import { type CalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import { NO_EMPLOYEE } from "@getbroccoli/sdk/agents";
import type { Label } from "@getbroccoli/sdk/records";

import { createLabelService } from "../../../core/labels";
import type { ModuleOptionsService } from "../../../core/moduleOptions";
import type { Task, TaskService } from "../../../core/tasks";
import {
  createEmployeeManagerService,
  createEmployeeReadService,
  type EmployeeReadService,
  securityForWrite,
} from "../../employees";
import {
  type AgentModuleOptions,
  agentModuleOptionsOf,
  agentTaskOf,
  type AgentTasks,
  type ApprovalCardAnswer,
  approvalCardOf,
  type ApprovalDecisionInput,
  type DecidedTask,
  decidedTaskOf,
  type PeoplePage,
  type Person,
  type WhoAmI,
} from "./agentAnswers";

/** What a person's own agent reads and does in Broccoli, as that person, through the MCP server. */
export interface McpAgentToolService {
  /** Who the caller is: their email, permission profiles, employee and manager today, and today's date. */
  whoAmI: (ctx: SecurityContext) => Promise<WhoAmI>;
  /** The people the caller may read, sorted by name, a page at a time, optionally searched. */
  findPeople: (
    ctx: SecurityContext,
    input: { search?: string; after?: string },
  ) => Promise<PeoplePage>;
  /** The modules whose options the caller may change, each with its options' values and rules. */
  listModuleOptions: (ctx: SecurityContext) => Promise<{ modules: AgentModuleOptions[] }>;
  /** Shared active labels an agent may suggest or pass to a module tool. */
  listLabels: (ctx: SecurityContext) => Promise<{ labels: Omit<Label, "archived">[] }>;
  /** Changes some of a module's options, as Settings does. */
  updateModuleOptions: (
    ctx: SecurityContext,
    input: { moduleId: string; values: unknown },
  ) => Promise<AgentModuleOptions>;
  /** The caller's tasks by where the ball is, each with its address in Broccoli at `origin`. */
  listMyTasks: (ctx: SecurityContext, input: { origin: string }) => Promise<AgentTasks>;
  /** A card to decide the caller's own task with a result form, and its one-time token. */
  showApproval: (
    ctx: SecurityContext,
    input: { taskId: string; origin: string },
  ) => Promise<ApprovalCardAnswer>;
  /** Decides the task with the result the person pressed on the card that carries `cardToken`. */
  decideApproval: (ctx: SecurityContext, input: ApprovalDecisionInput) => Promise<DecidedTask>;
}

/** A page an agent can show or reason over in one go. */
const PEOPLE_PER_PAGE = 25;

export function createMcpAgentToolService({
  tasks,
  moduleOptions,
  today = todayInLondon,
  ...dependencies
}: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  tasks: Pick<TaskService, "listMyTasks" | "readTask" | "issueDecisionToken" | "markDone">;
  moduleOptions: Pick<ModuleOptionsService, "list" | "update">;
  today?: () => CalendarDate;
}): McpAgentToolService {
  const employees = createEmployeeReadService(dependencies);
  const managers = createEmployeeManagerService(dependencies);
  const labels = createLabelService({ ...dependencies, recordTypes: {}, securityForWrite });
  return {
    async whoAmI(ctx) {
      const user = ctx.user!;
      const employee = await employees.readMyEmployee(ctx);
      const manager = employee
        ? (await managers.readManagers(ctx, [employee.id])).get(employee.id)
        : undefined;
      return {
        email: user.email,
        permissionProfiles: [...user.permissionProfiles],
        employee: employee && personOf(employee),
        manager: manager ? personOf(manager) : null,
        today: today(),
      };
    },
    async findPeople(ctx, { search, after }) {
      const page = await employees.listEmployees(ctx, {
        first: PEOPLE_PER_PAGE,
        after,
        filter: { search },
      });
      return {
        people: page.edges.map(({ node }) => personOf(node)),
        nextCursor: page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null,
      };
    },
    listModuleOptions: async (ctx) => ({
      modules: (await moduleOptions.list(ctx)).map(agentModuleOptionsOf),
    }),
    listLabels: async (ctx) => ({
      labels: (await labels.list(ctx, {})).map(({ id, name, colour, description }) => ({
        id,
        name,
        colour,
        description,
      })),
    }),
    updateModuleOptions: async (ctx, input) =>
      agentModuleOptionsOf(await moduleOptions.update(ctx, input)),
    async listMyTasks(ctx, { origin }) {
      const employeeId = ctx.user?.employeeId;
      if (!employeeId) {
        return { needsYou: [], waitingOnOthers: [], resolvedRecently: [], reason: NO_EMPLOYEE };
      }
      const mine = await tasks.listMyTasks(ctx);
      const names = await namesOf(employees, ctx, [
        ...mine.needsYou,
        ...mine.waitingOnOthers,
        ...mine.resolvedRecently,
      ]);
      const shown = (list: readonly Task[]) =>
        list.map((task) => agentTaskOf(task, { names, origin, employeeId }));
      return {
        needsYou: shown(mine.needsYou),
        waitingOnOthers: shown(mine.waitingOnOthers),
        resolvedRecently: shown(mine.resolvedRecently),
        reason: null,
      };
    },
    async showApproval(ctx, { taskId, origin }) {
      const { task, token, expiresAt } = await tasks.issueDecisionToken(ctx, taskId);
      const names = await namesOf(employees, ctx, [task]);
      return {
        card: approvalCardOf(task, { names, origin }),
        token,
        expiresAt: expiresAt?.toISOString() ?? null,
      };
    },
    async decideApproval(ctx, { taskId, cardToken, resultCode, comment }) {
      const task = await tasks.readTask(ctx, taskId);
      // Closed or not theirs: markDone refuses it as for any task.
      if (task.resultForm?.kind === "items" && task.isDecidableBy(ctx.user?.employeeId ?? "")) {
        throw new ApplicationError("CONFLICT", "Open the task to decide each item.");
      }
      const { task: decided } = await tasks.markDone(ctx, taskId, {
        result: { code: resultCode, comment: comment ?? null },
        decisionToken: cardToken,
        path: "card",
      });
      return decidedTaskOf(decided);
    },
  };
}

/** Full names of everyone the tasks name whom the caller may read, by employee id. */
async function namesOf(
  employees: EmployeeReadService,
  ctx: SecurityContext,
  tasks: readonly Task[],
): Promise<Map<string, string>> {
  const ids = new Set(
    tasks.flatMap(({ assigneeEmployeeId, askedByEmployeeId }) =>
      askedByEmployeeId ? [assigneeEmployeeId, askedByEmployeeId] : [assigneeEmployeeId],
    ),
  );
  const found = await employees.readEmployees(ctx, [...ids]);
  return new Map(
    [...found].map(([id, { firstName, lastName }]) => [id, `${firstName} ${lastName}`]),
  );
}

function personOf({ id, firstName, lastName, email, jobTitle }: Person): Person {
  return { id, firstName, lastName, email, jobTitle };
}
