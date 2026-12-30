import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import { sql } from "drizzle-orm";

import { employeeServices } from "./employeeServices";
import { EXAMPLE_PROFILES } from "./exampleProfiles";
import { seedUser } from "./seedUser";
import { employeeInviteService } from "./services";

/** A person with an open invite, and the owner who sent it. */
interface Invited {
  orm: Orm;
  owner: SecurityContext;
  employee: { id: string; email: string };
}

/** Moves the end of the person's invite into the past. */
export function expireInvite({ orm, employee }: Pick<Invited, "orm" | "employee">) {
  return orm.execute(
    sql`update employee_invites set expires_at = now() - interval '1 minute' where employee_id = ${employee.id}`,
  );
}

/** Each change after which a person's open invite no longer gives them its profiles. */
export const INVITE_ENDINGS: { ending: string; end: (invited: Invited) => Promise<unknown> }[] = [
  { ending: "expires", end: expireInvite },
  {
    ending: "is cancelled",
    end: ({ orm, owner, employee }) =>
      employeeInviteService(orm).cancel(owner, { employeeId: employee.id }),
  },
  {
    ending: "is replaced by one without the profile",
    end: ({ orm, owner, employee }) =>
      employeeInviteService(orm, { profiles: EXAMPLE_PROFILES }).send(
        owner,
        { employeeIds: [employee.id], profiles: [] },
        "https://copy.example.com",
      ),
  },
  {
    ending: "is for an email they no longer have",
    end: ({ orm, owner, employee }) =>
      employeeServices(orm).updateEmployee(owner, {
        id: employee.id,
        email: "new.address@example.com",
      }),
  },
  {
    ending: "is for an email another account has",
    end: ({ orm, employee }) => seedUser(orm, { email: employee.email }),
  },
  {
    ending: "is for an email another account has in other capitals",
    end: async ({ orm, employee }) => {
      await orm.execute(sql`update employees set email = upper(email) where id = ${employee.id}`);
      await seedUser(orm, { email: employee.email });
    },
  },
  {
    ending: "is for a demo person",
    end: ({ orm, employee }) =>
      orm.execute(sql`update employees set is_demo = true where id = ${employee.id}`),
  },
];
