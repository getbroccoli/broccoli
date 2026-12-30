import { onTestFinished, vi } from "vitest";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { PublishedEvent } from "@getbroccoli/sdk/events";
import type { ApprovalProcessKey } from "@getbroccoli/sdk/approvals";

import {
  approvalService,
  bankHolidayService,
  calendarDate,
  createLogger,
  employeesHandle,
  mcpAgentToolService,
  processService,
  recordsHandle,
  signedIn,
  taskService,
  transactWithApprovals,
  type TestSeed,
} from "@getbroccoli/api/testing";

import { createTimeOffRequestService, timeOffRecordType } from "../../src";
import { STANDARD_TIME_OFF_TYPES } from "../../src/domain";
import { mcpLeaveToolService } from "./mcpLeaveToolService";
import { ADMIN } from "./securityContexts";
import {
  bookTimeOffService,
  giveDefaultTermsStatutoryMinimum,
  readTermsPolicies,
  timeOffService,
} from "./timeOffService";

/** A requester with 20 days, their manager, and the same before-commit handlers as the API. */
export async function leaveRequestSetup(
  orm: Orm,
  seed: TestSeed,
  { today: day = "2026-11-26", requesterSignsIn = false } = {},
) {
  const today = () => calendarDate(day);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${day}T12:00:00Z`));
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const recordTypes = { time_off: timeOffRecordType(orm) };
  const published: PublishedEvent[] = [];
  const transact: Transact = transactWithApprovals(orm, { today, recordTypes }, (tx, events) => {
    published.push(...events);
    return requests.finishApprovals(tx, events);
  });
  const approvals = approvalService(orm, { today, transact, recordTypes });
  const timeOff = timeOffService(orm, { today: today() });
  const processes = processService(orm, { today, transact, recordTypes });
  const tasks = taskService(orm, {
    transact,
    decideApproval: (ctx, tx, input) => processes.decideApproval(ctx, tx, input),
  });
  const requests = createTimeOffRequestService({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm, recordTypes),
    transact,
    approvals,
    today,
    timeOff,
    logger: createLogger("silent"),
    bankHolidays: bankHolidayService(),
  });
  const login = requesterSignsIn ? await seed.user({ email: "amira@example.com" }) : null;
  const amira = await seed.employee({
    firstName: "Amira",
    lastName: "Hassan",
    startDate: "2025-01-01",
    userId: login?.id,
  });
  const rachel = await seed.employee({ firstName: "Rachel", lastName: "Doyle" });
  await seed.manager(amira.id, rachel.id);
  await giveDefaultTermsStatutoryMinimum(orm, seed, transact);
  const [annual] = await readTermsPolicies(orm, await seed.defaultTermsId());
  const ownInput = {
    timeOffTypeId: annual!.timeOffTypeId,
    startDate: "2026-12-07",
    endDate: "2026-12-09",
    halfDays: [{ date: "2026-12-09", dayPart: "morning" as const }],
    note: "Visiting my family.",
  };
  return {
    ownInput,
    input: { ...ownInput, employeeId: amira.id },
    changeAnnualLeaveApproval: (approvalProcessKey: ApprovalProcessKey | null) =>
      timeOffService(orm).changeType(ADMIN, {
        ...STANDARD_TIME_OFF_TYPES.annual_leave,
        id: annual!.timeOffTypeId,
        approvalProcessKey,
      }),
    managerId: rachel.id,
    requester: signedIn(orm, { employeeId: amira.id, profiles: ["EMPLOYEE"] }),
    manager: signedIn(orm, { employeeId: rachel.id, profiles: ["EMPLOYEE"] }),
    requests,
    bookings: bookTimeOffService(orm, { today: today(), transact, approvals }),
    tasks,
    timeOff,
    agentTools: mcpAgentToolService(orm, { transact, today, tasks }),
    leaveTools: mcpLeaveToolService(orm, { transact, today, timeOff, approvals }),
    managerAgent: signedIn(orm, {
      employeeId: rachel.id,
      profiles: ["EMPLOYEE"],
      agentConnection: { id: "rachel-agent", scopes: ["broccoli:read", "broccoli:write"] },
    }),
    requesterAgent: signedIn(orm, {
      employeeId: amira.id,
      profiles: ["EMPLOYEE"],
      agentConnection: { id: "amira-agent", scopes: ["broccoli:read", "broccoli:write"] },
    }),
    processes,
    published,
  };
}

/** A waiting request and its manager’s open approval task. `today` sets the fixture clock. */
export async function pendingRequest(
  orm: Orm,
  seed: TestSeed,
  options?: { startDate: string; endDate: string; today?: string },
) {
  const setup = await leaveRequestSetup(orm, seed, { today: options?.today });
  const input = options
    ? { ...setup.input, startDate: options.startDate, endDate: options.endDate, halfDays: [] }
    : setup.input;
  const request = await setup.requests.requestTimeOff(setup.requester, input);
  const [task] = (await setup.tasks.listMyTasks(setup.manager)).needsYou;
  return { ...setup, input, request, task: task! };
}
