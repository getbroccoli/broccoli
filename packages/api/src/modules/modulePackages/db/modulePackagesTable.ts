import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { jsonb } from "@getbroccoli/sdk/db";

import { files } from "../../../core/files";

/** What a package's manifest says it needs, kept with the package for builds and review. */
export interface StoredPackageManifest {
  sdk: string;
  webSdk: string;
  dependsOn: readonly string[];
}

/**
 * A module package uploaded to live, its bytes in the file store. A row never changes: a build
 * names its packages by digest, which names these exact bytes. Users and agent connections are
 * referenced without foreign keys, as sandbox runs do.
 */
export const modulePackages = pgTable(
  "module_packages",
  {
    id: uuid("id").primaryKey(),
    module: text("module").notNull(),
    version: text("version").notNull(),
    /** `sha256:` and the hex SHA-256 of the uploaded bytes; two people may upload the same bytes. */
    digest: text("digest").notNull(),
    manifest: jsonb("manifest").$type<StoredPackageManifest>().notNull(),
    fileId: uuid("file_id")
      .notNull()
      .references(() => files.id),
    submittedBy: text("submitted_by").notNull(),
    viaAgentConnection: text("via_agent_connection").notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("module_packages_digest").on(table.digest)],
);
