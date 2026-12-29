import { ormOf, type Orm } from "@getbroccoli/sdk/db";
import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";
import {
  isInRecordScope,
  PERMISSION_PROFILES,
  PrincipalSecurityContext,
  type EmployeeDirectory,
  type SecurityContext,
  type SignedInUser,
} from "@getbroccoli/sdk/security";
import { sql } from "drizzle-orm";

import { createLogger, expect, recordsHandle, test } from "#test/support";

import { createAppPages } from "../core/appPages";
import { readableAmong } from "../core/records";
import { createApprovalReadOrm } from "./approvalReadOrm";
import { employeeDirectory, employeeRecordType } from "./employees";
import { createTaskApprovalRecords } from "./taskApprovalRecords";

declare module "@getbroccoli/sdk/records" {
  interface RecordTypes {
    "acme.approvals.Employee": true;
  }
}

test("reads a visible approval item and a fresh reporting scope on each locked transaction's connection", async ({
  orm,
  seed,
  transact,
}) => {
  const user = await seed.user({ email: "manager@example.com" });
  const manager = await seed.employee({ userId: user.id });
  const report = await seed.employee();
  const currentReport = await seed.employee();
  const other = await seed.employee();
  await seed.manager(report.id, manager.id);
  await seed.manager(currentReport.id, manager.id);

  const { orm: scopedOrm, readIn } = createApprovalReadOrm(orm);
  const directory = employeeDirectory(scopedOrm);
  const pids = {
    prewarm: emptyPids(),
    firstRead: emptyPids(),
    secondRead: emptyPids(),
  };
  let activePids = pids.prewarm;
  const signedIn: SignedInUser = {
    userId: user.id,
    email: user.email,
    isOwner: false,
    permissionProfiles: ["EMPLOYEE"],
    employeeId: manager.id,
  };
  const counted = (read: EmployeeDirectory): EmployeeDirectory => ({
    ...read,
    reportsBelow: async (id) => {
      activePids.directory.push(await backendPid(scopedOrm));
      return read.reportsBelow(id);
    },
  });
  const ctx = managerContext(counted(directory), signedIn);
  const recordType = "acme.approvals.Employee";
  const registry = {
    [recordType]: employeePort(scopedOrm, (pid) => activePids.record.push(pid)),
  };
  const logger = createLogger("silent");
  const { readItemIds } = createTaskApprovalRecords({
    orm: scopedOrm,
    readIn,
    registry,
    records: {
      ...recordsHandle(scopedOrm, registry),
      securityForWrite: (caller, tx) =>
        caller.withDirectory?.(counted(employeeDirectory(tx))) ?? caller,
    },
    pages: createAppPages({ transact, logger }, [], registry),
    logger,
  });

  const recordIds = [report.id, currentReport.id, other.id];
  await ctx.recordScope("employee", "read");

  activePids = pids.firstRead;
  const first = await transact(async (tx) => {
    const pid = await backendPid(ormOf(tx));
    const visible = await readItemIds(ctx, tx, recordType, recordIds);
    return { pid, visible };
  });
  expect(first.visible).toEqual(new Set([report.id, currentReport.id]));

  await seed.manager(report.id, null);
  const freshCtx = managerContext(directory, signedIn);
  const freshScope = await freshCtx.recordScope("employee", "read");
  expect(isInRecordScope(freshScope, report.id)).toBe(false);

  activePids = pids.secondRead;
  const second = await transact(async (tx) => {
    const pid = await backendPid(ormOf(tx));
    const visible = await readItemIds(ctx, tx, recordType, recordIds);
    return { pid, visible };
  });
  expect(second.visible).toEqual(new Set([currentReport.id]));

  expect(pids.prewarm.directory).toHaveLength(1);
  expect(new Set(pids.firstRead.directory)).toEqual(new Set([first.pid]));
  expect(new Set(pids.firstRead.record)).toEqual(new Set([first.pid]));
  expect(new Set(pids.secondRead.directory)).toEqual(new Set([second.pid]));
  expect(new Set(pids.secondRead.record)).toEqual(new Set([second.pid]));
});

type CallbackPids = { directory: number[]; record: number[] };

function emptyPids(): CallbackPids {
  return { directory: [], record: [] };
}

function managerContext(directory: EmployeeDirectory, signedIn: SignedInUser): SecurityContext {
  return PrincipalSecurityContext.user(signedIn, directory, {
    profiles: {
      ...PERMISSION_PROFILES,
      EMPLOYEE: {
        builtIn: true,
        grants: [
          {
            key: "employee.read.reports",
            object: "employee",
            actions: ["read"],
            scope: "direct_reports",
          },
        ],
        operations: [],
      },
    },
  });
}

function employeePort(orm: Orm, recordPid: (pid: number) => void): RecordTypeRegistration {
  const registration = employeeRecordType(orm);
  if (!("permissions" in registration)) throw new Error("Expected scoped employee records");
  return {
    ...registration,
    graphqlType: "RecordRow",
    port: {
      label: "Employee",
      labelPlural: "Employees",
      title: "name",
      fields: [{ name: "name", label: "Name", kind: "text" }],
      list: () => {
        throw new Error("Unexpected record listing");
      },
      read: async (ctx, ids) => {
        recordPid(await backendPid(orm));
        const isReadable = await readableAmong(ctx, registration, ids);
        const records = await registration.loadRecords(ids.filter(isReadable));
        return new Map(
          [...records.keys()].map((id) => [
            id,
            { id, title: "Employee", values: { name: "Employee" } },
          ]),
        );
      },
    },
  };
}

async function backendPid(orm: Pick<Orm, "execute">): Promise<number> {
  const { rows } = await orm.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
  return rows[0]!.pid;
}
