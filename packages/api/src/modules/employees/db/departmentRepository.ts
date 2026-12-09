import { asc, count, eq, sql } from "drizzle-orm";
import { isUniqueViolation, type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import { type Department, DepartmentNameTakenError } from "../domain";
import { DEPARTMENT_NAME_UNIQUE, departments } from "./departmentsTable";
import { employees } from "./employeesTable";

/** Departments stored in Postgres, through the pool or inside a transaction. */
export interface DepartmentRepository {
  /** Every department with how many people are in it, by name ignoring case. */
  findAllWithPeopleCounts(): Promise<(Department & { peopleCount: number })[]>;
  /** The departments among these ids that exist. */
  findByIds(ids: readonly string[]): Promise<Department[]>;
  /** The department, held until the caller commits so nobody deletes it meanwhile; null when there is none. */
  findAndHold(id: string): Promise<Department | null>;
  /** Throws `DepartmentNameTakenError` when another department has the name. */
  insert(name: string): Promise<Department>;
  /** Writes the changes given; throws `DepartmentNameTakenError` like `insert`. */
  update(id: string, changes: { name: string }): Promise<void>;
  /**
   * Holds the department's row until the caller commits, so nobody moves into it while it is
   * deleted or changed, and returns it with how many people are in it; null when no department has
   * the id.
   */
  lockWithPeopleCount(id: string): Promise<(Department & { peopleCount: number }) | null>;
  delete(id: string): Promise<void>;
  deleteAll(): Promise<void>;
}

export function departmentRepository(db: Orm | Tx): DepartmentRepository {
  const orm = () => ormOf(db);

  return {
    findAllWithPeopleCounts: () =>
      orm()
        .select({ ...DEPARTMENT, peopleCount: count(employees.id) })
        .from(departments)
        .leftJoin(employees, eq(employees.departmentId, departments.id))
        .groupBy(departments.id)
        .orderBy(asc(sql`lower(${departments.name})`), asc(departments.id)),

    findByIds: (ids) =>
      orm()
        .select(DEPARTMENT)
        .from(departments)
        .where(sql`${departments.id} = any(${sql.param([...ids])}::uuid[])`),

    findAndHold: async (id) => {
      const [department] = await orm()
        .select(DEPARTMENT)
        .from(departments)
        .where(eq(departments.id, id))
        .for("share");
      return department ?? null;
    },

    insert: async (name) => {
      try {
        const [department] = await orm().insert(departments).values({ name }).returning(DEPARTMENT);
        return department!;
      } catch (error) {
        throw nameTakenOr(error);
      }
    },

    update: async (id, { name }) => {
      try {
        await orm().update(departments).set({ name }).where(eq(departments.id, id));
      } catch (error) {
        throw nameTakenOr(error);
      }
    },

    lockWithPeopleCount: async (id) => {
      const [department] = await orm()
        .select(DEPARTMENT)
        .from(departments)
        .where(eq(departments.id, id))
        .for("update");
      if (!department) {
        return null;
      }
      const [{ peopleCount }] = (await orm()
        .select({ peopleCount: count() })
        .from(employees)
        .where(eq(employees.departmentId, id))) as [{ peopleCount: number }];
      return { ...department, peopleCount };
    },

    delete: async (id) => {
      await orm().delete(departments).where(eq(departments.id, id));
    },

    deleteAll: async () => {
      await orm().delete(departments);
    },
  };
}

/** A department's own columns. */
const DEPARTMENT = { id: departments.id, name: departments.name };

function nameTakenOr(error: unknown): unknown {
  return isUniqueViolation(error, DEPARTMENT_NAME_UNIQUE) ? new DepartmentNameTakenError() : error;
}
