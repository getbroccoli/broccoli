import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "@getbroccoli/sdk/db";

import { user } from "../../auth";

export const LIST_VIEW_NAME_UNIQUE = "list_views_name_unique";
export const LIST_VIEW_BUILT_IN_UNIQUE = "list_views_built_in_unique";

/** How a saved view sorts, groups and picks columns; null follows the list's own, an empty sort or group means none. */
export interface ListViewLayout {
  sort: string | null;
  group: string | null;
  columns: string[] | null;
}

/** One person's saved view of a record list: a changed module view, a hidden module view or their own view. */
export const listViews = pgTable(
  "list_views",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    listId: text("list_id").notNull(),
    builtIn: text("built_in"),
    /** The module view an own view was copied from, whose conditions it keeps. */
    basedOn: text("based_on"),
    name: text("name"),
    hidden: boolean("hidden").notNull().default(false),
    position: integer("position").notNull().default(0),
    chips: jsonb("chips").$type<unknown>(),
    layout: jsonb("layout").$type<ListViewLayout>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("list_views_user_list_position_idx").on(
      table.userId,
      table.listId,
      table.position,
      table.createdAt,
      table.id,
    ),
    // "Dark Factory" and " dark factory " are one name among visible views.
    uniqueIndex(LIST_VIEW_NAME_UNIQUE)
      .on(table.userId, table.listId, sql`lower(${table.name})`)
      .where(sql`${table.hidden} = false and ${table.name} is not null`),
    uniqueIndex(LIST_VIEW_BUILT_IN_UNIQUE)
      .on(table.userId, table.listId, table.builtIn)
      .where(sql`${table.builtIn} is not null`),
  ],
);
