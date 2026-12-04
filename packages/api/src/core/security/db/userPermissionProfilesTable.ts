import { pgTable, primaryKey, text } from "drizzle-orm/pg-core";

import { user } from "../../auth";

/**
 * The permission profiles given to each user, beside `EMPLOYEE`, which everyone has and is never
 * stored, and `OWNER`, which comes from owning the instance. A profile is any key, as a module's
 * stays stored while the module is off; the application checks a key against the loaded profiles.
 */
export const userPermissionProfiles = pgTable(
  "user_permission_profiles",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    profile: text("profile").notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.profile] })],
);
