import { randomUUID } from "node:crypto";
import { and, count, eq, inArray, isNotNull, isNull, ne, sql, type SQL } from "drizzle-orm";

import {
  afterKeyset,
  anyOf,
  isForeignKeyViolation,
  isUniqueViolation,
  type Orm,
  ormOf,
  orderByKeyset,
  type Tx,
} from "@getbroccoli/sdk/db";
import type { CustomFieldValues } from "@getbroccoli/sdk/customFields";
import type { Employee } from "@getbroccoli/sdk/employees";

import { user } from "../../../core/auth";
import { createFileStorageService } from "../../../core/files";
import type { KeysetRow } from "@getbroccoli/sdk/db";
import type { RasterImage } from "../../../utils";
import { EmailTakenError, EmployeeHasDocumentsError, type NewEmployee } from "../domain";
import { departments } from "./departmentsTable";
import { EMPLOYEE_COLUMNS, employees } from "./employeesTable";
import { employmentRepository } from "./employmentRepository";
import {
  type DepartmentCount,
  type EmployeeFilterQuery,
  employeeFilterConditions,
  type EmployeePageQuery,
} from "./employeePageQuery";
import { openEmployments } from "./openEmployments";
import { keysetColumns } from "./employeeOrder";

const fileStorage = createFileStorageService();

/** The demo people, by the id of each one's employee and the address demo data names them by. */
type LinkedDemoPeople = { id: string; email: string }[];

/** Employees stored in Postgres, through the pool or inside a transaction, which inserts need. */
export interface EmployeeRepository {
  /** Throws `EmailTakenError` when another employee has the email. */
  insert(newEmployee: EmployeeRow): Promise<Employee>;
  /** Inserts demo employees with their avatars in one statement; throws `EmailTakenError` like `insert`. */
  insertDemo(demoEmployees: readonly NewDemoEmployee[]): Promise<Employee[]>;
  /** Inserts employees, skipping emails another employee has; returns the inserted ones. */
  insertSkippingTakenEmails(newEmployees: readonly EmployeeRow[]): Promise<Employee[]>;
  /**
   * Changes an employee's fields under the row's lock and returns the employee before and after;
   * null when no employee has the id. Throws `EmailTakenError` like `insert`.
   */
  update(
    id: string,
    changes: Partial<EmployeeFields>,
  ): Promise<{ before: Employee; after: Employee } | null>;
  /**
   * Stores an employee's new avatar, or none, and deletes the previous one's file unless another
   * row still uses it, such as a person or an unfinished import sharing the photo. Returns the
   * employee before and after; null when no employee has the id.
   */
  replaceAvatar(
    id: string,
    avatar: RasterImage | null,
  ): Promise<{ before: Employee; after: Employee } | null>;
  /**
   * Deletes an employee, their avatar and the user who signs in as them, and returns what was
   * deleted; null when no employee has the id.
   */
  delete(id: string): Promise<Employee | null>;
  findById(id: string): Promise<Employee | null>;
  /**
   * Locks existing employees in id order until the transaction ends and returns their ids;
   * changes to one person take turns, and missing employees are left out.
   */
  lockByIds(ids: readonly string[]): Promise<string[]>;
  /** Links the user who signs in as this employee. */
  linkUser(id: string, userId: string): Promise<void>;
  /**
   * Gives each demo employee without a user a new one, with no account to sign in with, named
   * after them and with `emailOf` its id as the address; returns the person each user signs in as.
   */
  linkNewUsersToDemo(emailOf: (userId: string) => string): Promise<LinkedDemoPeople>;
  /** The employee linked to this user, or null. */
  findByUserId(userId: string): Promise<Employee | null>;
  /** The employees linked to these users that exist. */
  findByUserIds(userIds: readonly string[]): Promise<Employee[]>;
  /** The employees among these ids that exist. */
  findByIds(ids: readonly string[]): Promise<Employee[]>;
  /**
   * Deletes every employee, their avatars and the users who sign in as them, but `keptUserId`,
   * locking out other employee writes until the caller commits; a file another row still
   * references fails it.
   */
  deleteAll(keptUserId: string | null): Promise<void>;
  /** The emails among these that an employee has. */
  findTakenEmails(emails: readonly string[]): Promise<string[]>;
  /** Every employee with a stored avatar. */
  findWithAvatars(): Promise<Employee[]>;
  hasAny(): Promise<boolean>;
  /** How many people the instance has. */
  count(): Promise<number>;
  hasDemo(): Promise<boolean>;
  /** The employees whose avatar is this file. */
  findIdsByAvatar(fileId: string): Promise<string[]>;
  /** Up to `limit` employees after `after`, with their sort values as Postgres computed them. */
  findPage(query: EmployeePageQuery): Promise<KeysetRow<Employee, unknown[]>[]>;
  /**
   * How many employees a page query's filters keep are in each department, by department name
   * ignoring case, with the employees in none last.
   */
  countByDepartment(query: EmployeeFilterQuery): Promise<DepartmentCount[]>;
}

const EMAIL_UNIQUE_CONSTRAINT = "employees_email_unique";
const DOCUMENTS_EMPLOYEE_FK = "documents_employee_id_employees_id_fk";

/** A demo employee to insert, with the avatar to store for them. */
export interface NewDemoEmployee {
  employee: NewEmployee & Pick<Employee, "locationId">;
  avatar: RasterImage;
}

export function employeeRepository(db: Orm | Tx): EmployeeRepository {
  const orm = () => ormOf(db);

  return {
    insert: async (newEmployee: EmployeeRow): Promise<Employee> => {
      await employmentRepository(db).lockForWrites();
      try {
        const inserted = await orm()
          .insert(employees)
          .values(newEmployee)
          .returning(EMPLOYEE_COLUMNS);
        const [employee] = await openEmployments(db, inserted, [newEmployee]);
        return employee!;
      } catch (error) {
        throw isUniqueViolation(error, EMAIL_UNIQUE_CONSTRAINT) ? new EmailTakenError() : error;
      }
    },

    insertDemo: async (demoEmployees: readonly NewDemoEmployee[]): Promise<Employee[]> => {
      const rows: EmployeeRow[] = [];
      for (const { employee, avatar } of demoEmployees) {
        const avatarFileId = await storeAvatar(db, avatar);
        rows.push({ ...employee, avatarFileId, isDemo: true });
      }
      await employmentRepository(db).lockForWrites();
      try {
        const inserted = await orm().insert(employees).values(rows).returning(EMPLOYEE_COLUMNS);
        return await openEmployments(db, inserted, rows);
      } catch (error) {
        throw isUniqueViolation(error, EMAIL_UNIQUE_CONSTRAINT) ? new EmailTakenError() : error;
      }
    },

    insertSkippingTakenEmails: async (newEmployees: readonly EmployeeRow[]) => {
      await employmentRepository(db).lockForWrites();
      const inserted: Employee[] = [];
      for (let start = 0; start < newEmployees.length; start += INSERT_BATCH_SIZE) {
        const batch = newEmployees.slice(start, start + INSERT_BATCH_SIZE);
        const rows = await orm()
          .insert(employees)
          .values(batch)
          .onConflictDoNothing({ target: employees.email })
          .returning(EMPLOYEE_COLUMNS);
        inserted.push(...(await openEmployments(db, rows, batch)));
      }
      return inserted;
    },

    update: async (id: string, changes: Partial<EmployeeFields>) => {
      await employmentRepository(db).lockForWrites();
      // Locked before it is read, so the read sees a change committed while it waited.
      await lockEmployees(orm(), [id]);
      const [before] = await orm()
        .select(EMPLOYEE_COLUMNS)
        .from(employees)
        .where(eq(employees.id, id));
      if (!before) {
        return null;
      }
      try {
        await orm().update(employees).set(changes).where(eq(employees.id, id));
      } catch (error) {
        throw isUniqueViolation(error, EMAIL_UNIQUE_CONSTRAINT) ? new EmailTakenError() : error;
      }
      // The changes are normalised as stored, so the stored employee is the old one with them.
      const after = { ...before, ...changes };
      delete after.fields;
      return { before, after };
    },

    replaceAvatar: async (id, avatar) => {
      const avatarFileId = avatar && (await storeAvatar(db, avatar));
      const saved = await employeeRepository(db).update(id, { avatarFileId });
      if (saved?.before.avatarFileId) {
        await deleteUnusedFile(db, saved.before.avatarFileId);
      }
      return saved;
    },

    delete: async (id: string): Promise<Employee | null> => {
      let employee: Employee | undefined;
      try {
        [employee] = await orm()
          .delete(employees)
          .where(eq(employees.id, id))
          .returning(EMPLOYEE_COLUMNS);
      } catch (error) {
        // A document still names the employee, and cascade would lose it and its bytes.
        if (isForeignKeyViolation(error, DOCUMENTS_EMPLOYEE_FK)) {
          throw new EmployeeHasDocumentsError();
        }
        throw error;
      }
      if (employee?.avatarFileId) {
        await fileStorage.deleteFiles(db, [employee.avatarFileId]);
      }
      if (employee?.userId) {
        // Their sessions, password and profiles go with the user.
        await orm().delete(user).where(eq(user.id, employee.userId));
      }
      return employee ?? null;
    },

    findById: async (id: string): Promise<Employee | null> => {
      const [employee] = await orm()
        .select(EMPLOYEE_COLUMNS)
        .from(employees)
        .where(eq(employees.id, id));
      return employee ?? null;
    },

    lockByIds: (ids) => lockEmployees(orm(), ids),

    linkUser: async (id, userId) => {
      await orm().update(employees).set({ userId }).where(eq(employees.id, id));
    },

    linkNewUsersToDemo: async (emailOf) => {
      const people = await orm()
        .select({
          id: employees.id,
          email: employees.email,
          firstName: employees.firstName,
          lastName: employees.lastName,
        })
        .from(employees)
        .where(and(eq(employees.isDemo, true), isNull(employees.userId)))
        .orderBy(employees.id);
      for (const person of people) {
        const userId = randomUUID();
        await orm()
          .insert(user)
          .values({
            id: userId,
            email: emailOf(userId),
            name: `${person.firstName} ${person.lastName}`,
            emailVerified: false,
          });
        await orm().update(employees).set({ userId }).where(eq(employees.id, person.id));
      }
      return people;
    },

    findByUserId: async (userId) => {
      const [employee] = await orm()
        .select(EMPLOYEE_COLUMNS)
        .from(employees)
        .where(eq(employees.userId, userId));
      return employee ?? null;
    },

    findByUserIds: (userIds) =>
      orm().select(EMPLOYEE_COLUMNS).from(employees).where(anyOf(employees.userId, userIds)),

    deleteAll: async (keptUserId): Promise<void> => {
      // Holds back concurrent inserts and updates until the caller commits, so none lands between
      // this delete and the caller's purge of employee history.
      await orm().execute(sql`lock table ${employees} in share row exclusive mode`);
      const deleted = await orm()
        .delete(employees)
        .returning({ avatarFileId: employees.avatarFileId, userId: employees.userId });
      await fileStorage.deleteFiles(
        db,
        deleted.flatMap(({ avatarFileId }) => (avatarFileId ? [avatarFileId] : [])),
      );
      const userIds = deleted.flatMap(({ userId }) => (userId ? [userId] : []));
      if (userIds.length > 0) {
        await orm()
          .delete(user)
          .where(and(inArray(user.id, userIds), keptUserId ? ne(user.id, keptUserId) : undefined));
      }
    },

    findByIds: (ids: readonly string[]) =>
      orm()
        .select(EMPLOYEE_COLUMNS)
        .from(employees)
        .where(sql`${employees.id} = any(${sql.param([...ids])}::uuid[])`),

    findTakenEmails: async (emails: readonly string[]): Promise<string[]> => {
      const rows = await orm()
        .select({ email: employees.email })
        .from(employees)
        // One array parameter: `inArray` binds one per email, and Postgres takes at most 65,535.
        .where(sql`${employees.email} = any(${sql.param([...emails])}::text[])`);
      return rows.map(({ email }) => email);
    },

    findWithAvatars: () =>
      orm().select(EMPLOYEE_COLUMNS).from(employees).where(isNotNull(employees.avatarFileId)),

    hasAny: () => exists(orm(), sql`true`),

    count: async () => {
      const [{ peopleCount }] = (await orm().select({ peopleCount: count() }).from(employees)) as [
        { peopleCount: number },
      ];
      return peopleCount;
    },

    hasDemo: () => exists(orm(), eq(employees.isDemo, true)),

    findIdsByAvatar: async (fileId: string) => {
      const rows = await orm()
        .select({ id: employees.id })
        .from(employees)
        .where(eq(employees.avatarFileId, fileId));
      return rows.map(({ id }) => id);
    },

    findPage: async ({ order, after, limit, sortField = null, ...filters }: EmployeePageQuery) => {
      const { scope } = filters;
      const columns = keysetColumns(order, sortField, scope);
      // A custom sort's cursor starts with the field's id, which no column holds.
      const prefix = sortField ? [sortField.id] : [];
      const keys = Object.fromEntries(
        columns.map(({ expression }, index) => [`key${index}`, expression]),
      );
      const rows = await orm()
        .select({ employee: EMPLOYEE_COLUMNS, ...keys })
        .from(employees)
        .where(
          and(
            ...employeeFilterConditions(orm(), filters),
            after ? afterKeyset(columns, after.slice(prefix.length)) : undefined,
          ),
        )
        .orderBy(...orderByKeyset(columns))
        .limit(limit);
      return rows.map((row) => ({
        node: row.employee,
        values: [
          ...prefix,
          ...columns.map((_, index) => (row as Record<string, unknown>)[`key${index}`]),
        ],
      }));
    },

    countByDepartment: (filters) =>
      orm()
        .select({ departmentId: employees.departmentId, count: count() })
        .from(employees)
        .leftJoin(departments, eq(departments.id, employees.departmentId))
        .where(and(...employeeFilterConditions(orm(), filters)))
        .groupBy(employees.departmentId, departments.name)
        .orderBy(sql`lower(${departments.name}) nulls last`),
  };
}

/** Rows per insert, well below Postgres's limit of 65,535 parameters. */
const INSERT_BATCH_SIZE = 1_000;

/** A new employee as stored, with the columns only the module itself sets. */
type EmployeeRow = NewEmployee &
  Partial<Pick<Employee, "avatarFileId" | "userId" | "locationId" | "departmentId">> & {
    isDemo?: boolean;
  };

/** The fields an update changes on the employee's own row; the start date is on their employments. */
type EmployeeFields = Omit<NewEmployee, "startDate"> &
  Pick<Employee, "avatarFileId" | "locationId" | "departmentId"> & { fields: CustomFieldValues };

async function exists(orm: ReturnType<typeof ormOf>, condition: SQL | undefined): Promise<boolean> {
  const rows = await orm.select({ id: employees.id }).from(employees).where(condition).limit(1);
  return rows.length > 0;
}

function storeAvatar(db: Orm | Tx, avatar: RasterImage): Promise<string> {
  return fileStorage.storeFile(db, { content: avatar.bytes, mimeType: avatar.mimeType });
}

/** Deletes a file no row uses any more, leaving one that is still referenced. */
async function deleteUnusedFile(db: Orm | Tx, fileId: string): Promise<void> {
  try {
    // A savepoint, so the refused delete leaves the caller's transaction usable.
    await ormOf(db).transaction((savepoint) => fileStorage.deleteFiles(savepoint, [fileId]));
  } catch (error) {
    if (!isForeignKeyViolation(error)) throw error;
  }
}

async function lockEmployees(orm: ReturnType<typeof ormOf>, ids: readonly string[]) {
  // In id order, so two callers locking overlapping people cannot deadlock.
  const rows = await orm
    .select({ id: employees.id })
    .from(employees)
    .where(inArray(employees.id, [...ids]))
    .orderBy(employees.id)
    .for("update");
  return rows.map(({ id }) => id);
}
