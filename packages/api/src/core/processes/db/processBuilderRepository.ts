import { and, eq, gt, inArray, not, notInArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { ormOf, type Orm, type Tx } from "@getbroccoli/sdk/db";

import {
  ONBOARDING_EXAMPLE,
  PROCESS_DEFINITION_SCHEMA_VERSION,
  WELCOME_NEW_STARTER,
} from "../domain";
import { processes, processVersions } from "./processesTable";
import { type StoredVersion, VERSION_COLUMNS } from "./processVersionRepository";

/** The processes admins see and edit, their drafts included; module processes are left out. */
export interface ProcessBuilderRepository {
  listProcesses(): Promise<AuthoredProcess[]>;
  findProcess(key: string): Promise<AuthoredProcess | null>;
  /** A new process that has only a draft, so nothing can run it yet. */
  insertProcess(process: { key: string; name: string; draft: unknown }): Promise<void>;
  rename(id: string, naming: { name: string; description: string }): Promise<void>;
  /** Writes the process's draft, making one with the next version number when it has none. */
  saveDraft(id: string, definition: unknown): Promise<void>;
  deleteDraft(id: string): Promise<void>;
  /** Makes the draft the version new runs use; it never changes after that. */
  publishDraft(id: string): Promise<void>;
  /** Deletes a process with its versions; only one that never ran can go. */
  deleteProcess(id: string): Promise<void>;
  /**
   * For a fresh workspace, whose people are gone: deletes every process admins made and brings the
   * ready-made ones back to the version, name and description they shipped with. No run may be left.
   */
  resetToShipped(): Promise<void>;
}

/** A process with the version new runs use, null before the first, and its draft if it has one. */
export interface AuthoredProcess {
  id: string;
  key: string;
  name: string;
  description: string;
  turnedOnAt: Date | null;
  builtIn: boolean;
  activeVersion: StoredVersion | null;
  draft: StoredVersion | null;
}

export function processBuilderRepository(db: Orm | Tx): ProcessBuilderRepository {
  const orm = ormOf(db);
  const drafts = alias(processVersions, "drafts");
  const selectAuthored = () =>
    orm
      .select({
        id: processes.id,
        key: processes.key,
        name: processes.name,
        description: processes.description,
        turnedOnAt: processes.turnedOnAt,
        builtIn: processes.builtIn,
        activeVersion: VERSION_COLUMNS,
        draft: {
          id: drafts.id,
          version: drafts.version,
          schemaVersion: drafts.definitionSchemaVersion,
          definition: drafts.definition,
        },
      })
      .from(processes)
      .leftJoin(processVersions, eq(processVersions.id, processes.activeVersionId))
      .leftJoin(drafts, and(eq(drafts.processId, processes.id), eq(drafts.status, "draft")));
  return {
    listProcesses() {
      return selectAuthored().where(not(isOfModule)).orderBy(processes.name, processes.id);
    },

    async findProcess(key) {
      const [found] = await selectAuthored().where(and(eq(processes.key, key), not(isOfModule)));
      return found ?? null;
    },

    async insertProcess({ key, name, draft }) {
      const [inserted] = await orm
        .insert(processes)
        .values({ key, name, description: "" })
        .returning({ id: processes.id });
      await this.saveDraft(inserted!.id, draft);
    },

    async rename(id, naming) {
      await orm
        .update(processes)
        .set({ ...naming, updatedAt: sql`now()` })
        .where(eq(processes.id, id));
    },

    async saveDraft(id, definition) {
      const written = { definition, definitionSchemaVersion: PROCESS_DEFINITION_SCHEMA_VERSION };
      const updated = await orm
        .update(processVersions)
        .set(written)
        .where(draftOf(id))
        .returning({ id: processVersions.id });
      if (updated.length > 0) return;
      const [last] = await orm
        .select({ version: sql<number>`coalesce(max(${processVersions.version}), 0)::int` })
        .from(processVersions)
        .where(eq(processVersions.processId, id));
      await orm
        .insert(processVersions)
        .values({ processId: id, version: last!.version + 1, status: "draft", ...written });
    },

    async deleteDraft(id) {
      await orm.delete(processVersions).where(draftOf(id));
    },

    async publishDraft(id) {
      const [published] = await orm
        .update(processVersions)
        .set({ status: "published" })
        .where(draftOf(id))
        .returning({ id: processVersions.id });
      await orm
        .update(processes)
        .set({ activeVersionId: published!.id, updatedAt: sql`now()` })
        .where(eq(processes.id, id));
    },

    async deleteProcess(id) {
      await orm.delete(processes).where(eq(processes.id, id));
    },

    async resetToShipped() {
      const editable = and(eq(processes.builtIn, false), not(isOfModule));
      await orm
        .delete(processes)
        .where(and(editable, notInArray(processes.key, Object.keys(READY_MADE))));
      await orm
        .update(processes)
        .set({ activeVersionId: processVersions.id })
        .from(processVersions)
        .where(
          and(
            editable,
            eq(processVersions.processId, processes.id),
            eq(processVersions.version, SHIPPED_VERSION),
          ),
        );
      for (const [key, naming] of Object.entries(READY_MADE)) {
        await orm.update(processes).set(naming).where(eq(processes.key, key));
      }
      const readyMade = orm.select({ id: processes.id }).from(processes).where(editable);
      await orm
        .delete(processVersions)
        .where(
          and(
            inArray(processVersions.processId, readyMade),
            gt(processVersions.version, SHIPPED_VERSION),
          ),
        );
    },
  };
}

/** The processes the migration adds for admins to use or edit, each published as version 1. */
const READY_MADE = {
  [WELCOME_NEW_STARTER]: {
    name: "Welcome a new starter",
    description:
      "Welcomes a new person on their start date: a 1:1 with their manager and coffee calls with colleagues.",
  },
  [ONBOARDING_EXAMPLE]: {
    name: "Onboarding example",
    description:
      "Onboards a new person from their start date: a 1:1 with their manager, coffee breaks, and their accounts, which they check once provisioned.",
  },
};
const SHIPPED_VERSION = 1;

/** A module's process is keyed `<moduleId>/<key>`, and its module's code defines it. */
const isOfModule = sql`strpos(${processes.key}, '/') > 0`;

function draftOf(processId: string) {
  return and(eq(processVersions.processId, processId), eq(processVersions.status, "draft"));
}
