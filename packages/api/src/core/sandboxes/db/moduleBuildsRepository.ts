import { and, desc, eq, lt, or } from "drizzle-orm";
import { ormOf, type Orm, type Tx } from "@broccoli/sdk/db";

import { moduleBuilds, type ModuleBuild } from "./moduleBuildsTable";

export function moduleBuildsRepository(db: Orm | Tx) {
  const orm = ormOf(db);
  const select = () => orm.select().from(moduleBuilds);
  return {
    async approvalForRun(runId: string) {
      const [row] = await select().where(eq(moduleBuilds.testedInRun, runId));
      return row ?? null;
    },
    async approve(approval: typeof moduleBuilds.$inferInsert) {
      const [row] = await orm.insert(moduleBuilds).values(approval).returning();
      return row!;
    },
    async approvals(limit: number, after?: Pick<ModuleBuild, "approvedAt" | "id">) {
      return select()
        .where(
          after &&
            or(
              lt(moduleBuilds.approvedAt, after.approvedAt),
              and(eq(moduleBuilds.approvedAt, after.approvedAt), lt(moduleBuilds.id, after.id)),
            ),
        )
        .orderBy(desc(moduleBuilds.approvedAt), desc(moduleBuilds.id))
        .limit(limit);
    },
  };
}
