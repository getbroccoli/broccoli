import { and, eq, gt, ilike, isNotNull, ne, or, sql } from "drizzle-orm";
import { type Orm, ormOf } from "@getbroccoli/sdk/db";

import { user } from "../../../core/auth";
import { employees } from "./employeesTable";

export interface SandboxPeopleRepository {
  /** Existing users linked to sandbox people, plus the credentialless owner. */
  findPage(query: {
    ownerId: string;
    search: string;
    after: string | null;
    limit: number;
    subject?: string;
  }): Promise<
    {
      id: string;
      employeeId: string | null;
      name: string;
      sample: boolean | null;
    }[]
  >;
}

export function sandboxPeopleRepository(orm: Orm): SandboxPeopleRepository {
  return {
    async findPage({ ownerId, search, after, limit, subject }) {
      const owner = eq(user.id, ownerId);
      const name = sql<string>`coalesce(${employees.firstName} || ' ' || ${employees.lastName}, ${user.name})`;
      const literal = search.replace(/[\\%_]/g, "\\$&");
      return ormOf(orm)
        .select({ id: user.id, employeeId: employees.id, name, sample: employees.isDemo })
        .from(user)
        .leftJoin(employees, eq(employees.userId, user.id))
        .where(
          and(
            or(owner, isNotNull(employees.id)),
            subject ? eq(user.id, subject) : undefined,
            search ? ilike(name, `%${literal}%`) : undefined,
            after === null
              ? undefined
              : and(ne(user.id, ownerId), after === ownerId ? undefined : gt(user.id, after)),
          ),
        )
        .orderBy(sql`case when ${owner} then 0 else 1 end`, user.id)
        .limit(limit);
    },
  };
}
