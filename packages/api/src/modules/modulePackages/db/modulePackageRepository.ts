import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { ormOf, type Orm, type Tx } from "@getbroccoli/sdk/db";

import { user } from "../../../core/auth";
import { modulePackages } from "./modulePackagesTable";

export type StoredModulePackage = typeof modulePackages.$inferSelect;

/** Uploaded module packages. Rows are only inserted: a package's record and bytes never change. */
export interface ModulePackageRepository {
  insert(row: StoredModulePackage): Promise<void>;
  /** The rows with these ids, in no particular order. */
  findByIds(ids: readonly string[]): Promise<StoredModulePackage[]>;
  /** The rows with these digests, in no particular order; one digest may have several rows. */
  findByDigests(digests: readonly string[]): Promise<StoredModulePackage[]>;
  /** The row of these bytes uploaded through this agent connection, if any. */
  findOwn(connectionId: string, digest: string): Promise<StoredModulePackage | null>;
  /** A row of this module and version holding other bytes, if any. */
  findOtherContents(
    module: string,
    version: string,
    digest: string,
  ): Promise<StoredModulePackage | null>;
  /** The newest rows, with their submitter's name; only one connection's when given. */
  listNewest(input: {
    viaAgentConnection?: string;
    limit: number;
  }): Promise<(StoredModulePackage & { submitterName: string })[]>;
}

export function modulePackageRepository(db: Orm | Tx): ModulePackageRepository {
  const orm = () => ormOf(db);
  return {
    async insert(row) {
      await orm().insert(modulePackages).values(row);
    },
    async findByIds(ids) {
      if (ids.length === 0) return [];
      return orm()
        .select()
        .from(modulePackages)
        .where(inArray(modulePackages.id, [...ids]));
    },
    async findByDigests(digests) {
      if (digests.length === 0) return [];
      return orm()
        .select()
        .from(modulePackages)
        .where(inArray(modulePackages.digest, [...digests]));
    },
    async findOwn(connectionId, digest) {
      const [row] = await orm()
        .select()
        .from(modulePackages)
        .where(
          and(
            eq(modulePackages.viaAgentConnection, connectionId),
            eq(modulePackages.digest, digest),
          ),
        );
      return row ?? null;
    },
    async findOtherContents(module, version, digest) {
      const [row] = await orm()
        .select()
        .from(modulePackages)
        .where(
          and(
            eq(modulePackages.module, module),
            eq(modulePackages.version, version),
            ne(modulePackages.digest, digest),
          ),
        );
      return row ?? null;
    },
    async listNewest({ viaAgentConnection, limit }) {
      const rows = await orm()
        .select({ row: modulePackages, submitterName: user.name })
        .from(modulePackages)
        .innerJoin(user, eq(user.id, modulePackages.submittedBy))
        .where(
          viaAgentConnection === undefined
            ? undefined
            : eq(modulePackages.viaAgentConnection, viaAgentConnection),
        )
        .orderBy(desc(modulePackages.submittedAt), desc(modulePackages.id))
        .limit(limit);
      return rows.map(({ row, submitterName }) => ({ ...row, submitterName }));
    },
  };
}
