import { count, desc, isNull } from "drizzle-orm";
import { eq, inArray, isUniqueViolation, ormOf, sql, type Orm, type Tx } from "@getbroccoli/sdk/db";

import { LABEL_NAME_UNIQUE, labels } from "./labelTable";

/** Storage for the instance's shared catalogue. */
export interface LabelRepository {
  list(includeArchived: boolean): Promise<StoredLabel[]>;
  latest(): Promise<StoredLabel | undefined>;
  count(): Promise<number>;
  lockCatalogue(): Promise<void>;
  findByName(name: string): Promise<StoredLabel | undefined>;
  findForChange(id: string): Promise<StoredLabel | undefined>;
  findForAssignment(ids: readonly string[]): Promise<StoredLabel[]>;
  insert(label: NewLabel): Promise<StoredLabel>;
  update(id: string, changes: LabelChanges): Promise<StoredLabel>;
}

export type StoredLabel = typeof labels.$inferSelect;
type NewLabel = Pick<typeof labels.$inferInsert, "name" | "colour" | "description" | "createdBy">;
type LabelChanges = Partial<Pick<StoredLabel, "name" | "colour" | "description" | "archivedAt">>;

export function labelRepository(database: Orm | Tx): LabelRepository {
  const db = ormOf(database);
  return {
    list: (includeArchived) =>
      db
        .select()
        .from(labels)
        .where(includeArchived ? undefined : isNull(labels.archivedAt))
        .orderBy(labelOrder),
    latest: async () => {
      const [row] = await db
        .select()
        .from(labels)
        .orderBy(desc(labels.createdAt), desc(labels.id))
        .limit(1);
      return row;
    },
    count: async () => {
      const [row] = await db.select({ count: count() }).from(labels);
      return row!.count;
    },
    lockCatalogue: async () => {
      // The count limit is shared across all names, including archived labels.
      await db.execute(sql`lock table ${labels} in share row exclusive mode`);
    },
    findByName: async (name) => {
      const [row] = await db
        .select()
        .from(labels)
        .where(sql`${labelOrder} = lower(${name})`);
      return row;
    },
    findForChange: async (id) => {
      const [row] = await db.select().from(labels).where(eq(labels.id, id)).for("update");
      return row;
    },
    findForAssignment: (ids) =>
      db
        .select()
        .from(labels)
        .where(inArray(labels.id, [...ids]))
        .orderBy(labelOrder)
        .for("share"),
    insert: async (label) => {
      const [row] = await db.insert(labels).values(label).returning();
      return row!;
    },
    update: async (id, changes) => {
      const [row] = await db.update(labels).set(changes).where(eq(labels.id, id)).returning();
      return row!;
    },
  };
}

export const labelOrder = sql`lower(${labels.name})`;

export function isLabelNameTaken(error: unknown): boolean {
  return isUniqueViolation(error, LABEL_NAME_UNIQUE);
}
