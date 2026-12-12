import { ApplicationError, invalidInput, parseUuid } from "@getbroccoli/sdk";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { createRecordHistoryService } from "../../../core/records";
import { departmentRepository } from "../db";
import { type Department, DepartmentNameTakenError, parseDepartmentName } from "../domain";

/** A department with how many people are in it now. */
export interface DepartmentWithPeopleCount extends Department {
  peopleCount: number;
}

/**
 * The named parts of the company, which admins manage as workspace settings. Everyone who reads
 * employees reads them, since a person's department is an ordinary employee field.
 */
export interface DepartmentService {
  /** Every department, by name ignoring case, with how many people are in each. */
  listDepartments: (ctx: SecurityContext) => Promise<DepartmentWithPeopleCount[]>;
  /** Adds a department; refuses a name another department has, ignoring case. Admins only. */
  createDepartment: (ctx: SecurityContext, input: { name: string }) => Promise<Department>;
  /**
   * Renames a department and returns the row this call wrote with how many people are in it; a name
   * another department has, ignoring case, is refused. Admins only.
   */
  updateDepartment: (
    ctx: SecurityContext,
    input: { id: string; name?: string | null },
  ) => Promise<DepartmentWithPeopleCount>;
  /** Deletes a department nobody is in; refuses one someone is in with CONFLICT. Admins only. */
  deleteDepartment: (
    ctx: SecurityContext,
    input: { id: string },
  ) => Promise<{ deletedDepartmentId: string }>;
}

const recordHistory = createRecordHistoryService();

export function createDepartmentService({
  orm,
  transact,
  logger,
}: Pick<ModuleDependencies, "orm" | "transact" | "logger">): DepartmentService {
  const departments = departmentRepository(orm);
  return {
    async listDepartments(ctx) {
      await requireEmployeeRead(ctx);
      return departments.findAllWithPeopleCounts();
    },
    async createDepartment(ctx, input) {
      ctx.require("MANAGE_WORKSPACE");
      const name = parseDepartmentName(input.name);
      const department = await refuseTakenName(() =>
        transact(async (tx) => {
          const department = await departmentRepository(tx).insert(name);
          await recordHistory.appendEdits(ctx, tx, "department", "CREATED", [
            {
              recordId: department.id,
              changes: [{ field: "name", oldValue: null, newValue: name }],
            },
          ]);
          return department;
        }),
      );
      logger.info({ departmentId: department.id }, "Added a department");
      return department;
    },
    async updateDepartment(ctx, input) {
      ctx.require("MANAGE_WORKSPACE");
      const id = parseDepartmentId(input.id);
      // A department always has a name, so null is refused as a blank one.
      const name = input.name === undefined ? undefined : parseDepartmentName(input.name ?? "");
      const { before, changes } = await refuseTakenName(() =>
        transact(async (tx) => {
          const before = await departmentRepository(tx).lockWithPeopleCount(id);
          if (!before) {
            throw departmentNotFound();
          }
          const changes = name !== undefined && name !== before.name ? { name } : {};
          if (changes.name !== undefined) {
            await departmentRepository(tx).update(id, changes);
            await recordHistory.appendEdits(ctx, tx, "department", "UPDATED", [
              {
                recordId: id,
                changes: [{ field: "name", oldValue: before.name, newValue: changes.name }],
              },
            ]);
          }
          return { before, changes };
        }),
      );
      if (changes.name !== undefined) {
        logger.info({ departmentId: id }, "Renamed a department");
      }
      return { id, name: changes.name ?? before.name, peopleCount: before.peopleCount };
    },
    async deleteDepartment(ctx, input) {
      ctx.require("MANAGE_WORKSPACE");
      const id = parseDepartmentId(input.id);
      await transact(async (tx) => {
        const department = await departmentRepository(tx).lockWithPeopleCount(id);
        if (!department) {
          throw departmentNotFound();
        }
        if (department.peopleCount > 0) {
          throw new ApplicationError("CONFLICT", `Move everyone out of ${department.name} first.`);
        }
        await departmentRepository(tx).delete(id);
        await recordHistory.appendEdits(ctx, tx, "department", "DELETED", [
          { recordId: id, changes: [{ field: "name", oldValue: department.name, newValue: null }] },
        ]);
      });
      logger.info({ departmentId: id }, "Deleted a department");
      return { deletedDepartmentId: id };
    },
  };
}

/** Departments are read with employees: a caller who reads no employee reads no department. */
async function requireEmployeeRead(ctx: SecurityContext): Promise<void> {
  if ((await ctx.recordScope("employee", "read")) === "none") {
    throw new ApplicationError("FORBIDDEN", "You are not allowed to do this.");
  }
}

function parseDepartmentId(id: string): string {
  const parsed = parseUuid(id);
  if (!parsed) {
    throw departmentNotFound();
  }
  return parsed;
}

async function refuseTakenName<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (error instanceof DepartmentNameTakenError) {
      throw invalidInput([{ field: "name", code: "taken" }]);
    }
    throw error;
  }
}

function departmentNotFound(): ApplicationError {
  return new ApplicationError("NOT_FOUND", "No department has this id.");
}
