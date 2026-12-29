import { readFile } from "node:fs/promises";
import { type CalendarDate, todayInUtc } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { DemoPart } from "@getbroccoli/sdk/module";
import { PrincipalSecurityContext, type SecurityContext } from "@getbroccoli/sdk/security";

import { parseRasterImage, type RasterImage } from "../../../utils";
import { createEmployeeSetupService } from "../../employees";
import { permissionProfilesRepository } from "../../../core/security";
import type { TaskService } from "../../../core/tasks";
import { type DemoTask, DEMO_PEOPLE_PARTNER, demoPeople, demoTasks } from "../domain";

const employeeSetup = createEmployeeSetupService();

/** Writes the demo company inside the caller's transaction. */
export type DemoFill = (tx: Tx) => Promise<void>;

/** The demo company's people, with each module's part, prepared for a demo start. */
export interface DemoFillService {
  /**
   * Reads the demo company's avatars, so no file I/O runs while a transaction holds locks, and
   * returns its fill: for an instance without employees, the demo company, each module's part of
   * it, and a few tasks the people asked of each other; otherwise nothing.
   */
  prepareDemoFill: (today?: CalendarDate) => Promise<DemoFill>;
}

export function createDemoFillService({
  demoParts,
  tasks,
  employees,
}: {
  /** The parts of the modules the build runs. */
  demoParts: readonly DemoPart[];
  tasks: Pick<TaskService, "createTask">;
  employees: Employees;
}): DemoFillService {
  return {
    async prepareDemoFill(today = todayInUtc()) {
      const fillPeople = await prepareDemoPeople(today);
      const ctx = PrincipalSecurityContext.system();
      return async (tx) => {
        const idsByEmail = await fillPeople(tx);
        if (idsByEmail) {
          const demoEmployees = await employees.trusted(tx).read([...idsByEmail.values()]);
          for (const { fill } of demoParts) await fill(ctx, tx, [...demoEmployees.values()]);
          await addDemoTasks(ctx, tx, tasks, demoTasks(today), idsByEmail);
        }
      };
    },
  };
}

/**
 * Reads the bundled avatars and returns the sample roster's usual setup, including managers, which
 * also writes the demo company's People Partner profile.
 */
export async function prepareDemoPeople(today = todayInUtc()) {
  const people = demoPeople(today);
  const avatars = await readAvatars(people.map(({ key }) => key));
  const ctx = PrincipalSecurityContext.system();
  return async (tx: Tx) => {
    const idsByEmail = await employeeSetup.createDemoEmployees(
      ctx,
      tx,
      people.map(({ employee, managerEmail, locationName, isOwner }, index) => ({
        employee,
        avatar: avatars[index]!,
        managerEmail,
        locationName,
        isOwner,
      })),
      { kind: "ADDED_WITH_DEMO" },
    );
    if (idsByEmail) await addDemoPeoplePartnerProfile(tx);
    return idsByEmail;
  };
}

async function addDemoTasks(
  ctx: SecurityContext,
  tx: Tx,
  tasks: Pick<TaskService, "createTask">,
  demo: readonly DemoTask[],
  idsByEmail: ReadonlyMap<string, string>,
) {
  for (const { assigneeEmail, askedByEmail, ...task } of demo) {
    await tasks.createTask(ctx, tx, {
      ...task,
      type: "manual_to_do",
      // The built-in notification processes skip it, so exploring the demo emails nobody.
      sourceKey: "demo_fill",
      assigneeEmployeeId: idsByEmail.get(assigneeEmail)!,
      askedByEmployeeId: idsByEmail.get(askedByEmail)!,
    });
  }
}

/**
 * Writes the demo's People Partner profile with nobody holding it: a self-hosted demo signs in only
 * the owner, and a sandbox gives it to the HR person.
 */
async function addDemoPeoplePartnerProfile(tx: Tx) {
  await permissionProfilesRepository(tx).insert({
    key: DEMO_PEOPLE_PARTNER.key,
    label: DEMO_PEOPLE_PARTNER.label,
    description: DEMO_PEOPLE_PARTNER.description,
    added: [...DEMO_PEOPLE_PARTNER.grants],
    operationsAdded: [],
  });
}

/** The shipped avatars are 256 px WebP files of about 10 KB. */
const AVATAR_MAX_BYTES = 64 * 1024;

/** The avatar of each person, by key, read from the files shipped next to the code. */
async function readAvatars(keys: readonly string[]): Promise<RasterImage[]> {
  return Promise.all(
    keys.map(async (key) => {
      const bytes = await readFile(new URL(`../avatars/${key}.webp`, import.meta.url));
      const avatar = parseRasterImage(bytes, { maxBytes: AVATAR_MAX_BYTES });
      if (!avatar) {
        throw new Error(`The demo avatar ${key}.webp is not a valid image`);
      }
      return avatar;
    }),
  );
}
