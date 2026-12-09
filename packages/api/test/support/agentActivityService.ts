import type { Orm, Transact } from "@getbroccoli/sdk/db";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import { createAgentActivityService } from "../../src/core/agentAccess";
import { createLogger } from "../../src/core/logger";
import { emptyEmployeeDirectory } from "./testSecurityContext";
import { testTransactor } from "./testTransactor";

/** People's agent activity on `orm`, with a silent logger. */
export const agentActivityService = (
  orm: Orm,
  { transact = testTransactor(orm) }: { transact?: Transact } = {},
) =>
  createAgentActivityService({
    orm,
    transact,
    logger: createLogger("silent"),
  });

/** The activity the person `userId` sees on their own page, newest first. */
export async function agentActivityOf(orm: Orm, userId: string) {
  const ctx = PrincipalSecurityContext.user(
    {
      userId,
      email: `${userId}@example.com`,
      isOwner: false,
      permissionProfiles: ["EMPLOYEE"],
      employeeId: null,
    },
    emptyEmployeeDirectory,
  );
  const { edges } = await agentActivityService(orm).listMyActivity(ctx, {});
  return edges.map(({ node }) => node);
}
