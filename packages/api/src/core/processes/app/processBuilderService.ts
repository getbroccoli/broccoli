import { randomUUID } from "node:crypto";
import { ApplicationError, invalidInput, type Logger, parseUuid } from "@getbroccoli/sdk";
import type { Orm, Transact, Tx } from "@getbroccoli/sdk/db";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { createRecordHistoryService } from "../../records";
import { type AuthoredProcess, processBuilderRepository, processRepository } from "../db";
import {
  checkDraft,
  type DraftCheck,
  type DraftProblem,
  previewProcess,
  type ProcessCatalog,
  type ProcessPreview,
  type TriggeringEvents,
} from "../domain";
import type { PeoplePort } from "../ports";
import { type BuilderCatalog, builderCatalogOf, type ReadCustomFieldLabel } from "./builderCatalog";
import { type PreviewInput, readPreviewScenario } from "./previewInput";

/**
 * Where those who manage the workspace write processes. A process is edited as a draft; publishing
 * makes the draft the version new runs use, and runs already started stay on the one they have.
 */
export interface ProcessBuilderService {
  listProcesses(ctx: SecurityContext): Promise<AuthoredProcess[]>;
  /** The process with its draft; null for none, or for a module's own. */
  readProcess(ctx: SecurityContext, processKey: string): Promise<AuthoredProcess | null>;
  /** The record types and events a process may name, as admins read them. */
  readCatalog(ctx: SecurityContext): BuilderCatalog;
  /** A new process with an empty draft, which nothing can start. */
  createProcess(ctx: SecurityContext, name: string): Promise<AuthoredProcess>;
  /** Keeps the draft as it is, finished or not. */
  saveDraft(ctx: SecurityContext, input: ProcessDraftInput): Promise<AuthoredProcess>;
  /** Everything that stops this definition from being published. */
  checkDefinition(ctx: SecurityContext, definition: unknown): Promise<DraftProblem[]>;
  /** Plays the definition through for a made-up case; it gives nobody a task and writes nothing. */
  preview(ctx: SecurityContext, input: PreviewInput): Promise<PreviewResult>;
  /** Makes the draft the version new runs use; INVALID_INPUT naming the steps to fix first. */
  publishDraft(ctx: SecurityContext, processKey: string): Promise<AuthoredProcess>;
  /** Back to the published version; a process never published goes, and null is returned. */
  discardDraft(ctx: SecurityContext, processKey: string): Promise<AuthoredProcess | null>;
}

export interface ProcessDraftInput {
  processKey: string;
  name: string;
  description: string;
  definition: unknown;
}

/** The preview, or the problems to fix before there can be one. */
export interface PreviewResult {
  problems: DraftProblem[];
  preview: ProcessPreview | null;
}

export interface ProcessBuilderDependencies {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  people: PeoplePort;
  catalogOf: () => ProcessCatalog;
  recordTypes: RecordTypeRegistry;
  triggeringEvents: TriggeringEvents;
  customFieldLabel?: ReadCustomFieldLabel;
}

export function createProcessBuilderService({
  orm,
  transact,
  logger,
  people,
  catalogOf,
  recordTypes,
  triggeringEvents,
  customFieldLabel = () => undefined,
}: ProcessBuilderDependencies): ProcessBuilderService {
  const check = (tx: Tx, definition: unknown) =>
    withPeopleChecked(tx, people, checkDraft(definition, catalogOf()));

  return {
    async listProcesses(ctx) {
      ctx.require("MANAGE_WORKSPACE");
      return processBuilderRepository(orm).listProcesses();
    },

    async readProcess(ctx, processKey) {
      ctx.require("MANAGE_WORKSPACE");
      return processBuilderRepository(orm).findProcess(processKey);
    },

    readCatalog(ctx) {
      ctx.require("MANAGE_WORKSPACE");
      return builderCatalogOf(catalogOf(), recordTypes, triggeringEvents, customFieldLabel);
    },

    async createProcess(ctx, name) {
      ctx.require("MANAGE_WORKSPACE");
      const key = randomUUID();
      const created = await transact(async (tx) => {
        await processBuilderRepository(tx).insertProcess({
          key,
          name: readName(name),
          draft: EMPTY_DRAFT,
        });
        return requireProcess(tx, key);
      });
      logger.info({ processKey: key }, "Process created");
      return created;
    },

    async saveDraft(ctx, { processKey, name, description, definition }) {
      ctx.require("MANAGE_WORKSPACE");
      refuseUnreadableDraft(definition);
      const naming = { name: readName(name), description: readDescription(description) };
      const saved = await transact(async (tx) => {
        const process = await lockEditable(tx, processKey);
        await processBuilderRepository(tx).rename(process.id, naming);
        await processBuilderRepository(tx).saveDraft(process.id, definition);
        return requireProcess(tx, processKey);
      });
      logger.info({ processKey, version: saved.draft?.version }, "Process draft saved");
      return saved;
    },

    async checkDefinition(ctx, definition) {
      ctx.require("MANAGE_WORKSPACE");
      return (await transact((tx) => check(tx, definition))).problems;
    },

    async preview(ctx, input) {
      ctx.require("MANAGE_WORKSPACE");
      const { definition, problems } = await transact((tx) => check(tx, input.definition));
      if (!definition) return { problems, preview: null };
      return {
        problems,
        preview: previewProcess(definition, readPreviewScenario(definition, input)),
      };
    },

    async publishDraft(ctx, processKey) {
      ctx.require("MANAGE_WORKSPACE");
      const published = await transact(async (tx) => {
        const process = await lockEditable(tx, processKey);
        if (!process.draft) {
          throw new ApplicationError("CONFLICT", `${process.name} has no changes to publish.`);
        }
        const { problems } = await check(tx, process.draft.definition);
        if (problems.length > 0) throw invalidInput(problems.map(fieldErrorOf));
        await processBuilderRepository(tx).publishDraft(process.id);
        await recordPublished(ctx, tx, process);
        return requireProcess(tx, processKey);
      });
      logger.info(
        { processKey, version: published.activeVersion?.version },
        "Process version published",
      );
      return published;
    },

    async discardDraft(ctx, processKey) {
      ctx.require("MANAGE_WORKSPACE");
      const kept = await transact(async (tx) => {
        const process = await lockEditable(tx, processKey);
        if (!process.activeVersion) {
          await processBuilderRepository(tx).deleteProcess(process.id);
          return null;
        }
        await processBuilderRepository(tx).deleteDraft(process.id);
        return requireProcess(tx, processKey);
      });
      logger.info({ processKey, processDeleted: kept === null }, "Process draft discarded");
      return kept;
    },
  };
}

async function requireProcess(db: Orm | Tx, processKey: string): Promise<AuthoredProcess> {
  const process = await processBuilderRepository(db).findProcess(processKey);
  if (!process) throw new ApplicationError("NOT_FOUND", "No process has this key.");
  return process;
}

/** The process as it stands under its lock, so changes to its draft take turns. */
async function lockEditable(tx: Tx, processKey: string): Promise<AuthoredProcess> {
  const { id, builtIn, name } = await requireProcess(tx, processKey);
  if (builtIn) {
    throw new ApplicationError("CONFLICT", `${name} is built into Broccoli and cannot be edited.`);
  }
  await processRepository(tx).lockProcess(id);
  return requireProcess(tx, processKey);
}

/** A role held by someone who is not in Broccoli would leave its tasks with nobody. */
async function withPeopleChecked(
  tx: Tx,
  people: PeoplePort,
  checked: DraftCheck,
): Promise<DraftCheck> {
  const roles = checked.definition?.roles ?? [];
  if (roles.length === 0) return checked;
  const found = await people.readPeople(
    tx,
    roles.map(({ employeeId }) => employeeId).filter((id) => parseUuid(id) !== null),
  );
  const problems = roles
    .filter(({ employeeId }) => !found.has(employeeId))
    .map(({ key }): DraftProblem => ({ code: "PERSON_UNKNOWN", stepKey: null, about: key }));
  return problems.length > 0 ? { definition: null, problems } : checked;
}

function readName(name: string): string {
  const read = name.trim();
  if (!read) throw invalidInput([{ field: "name", code: "required" }]);
  if (read.length > NAME_MAX_LENGTH) throw invalidInput([{ field: "name", code: "too_long" }]);
  return read;
}

function readDescription(description: string): string {
  const read = description.trim();
  if (read.length > DESCRIPTION_MAX_LENGTH) {
    throw invalidInput([{ field: "description", code: "too_long" }]);
  }
  return read;
}

/** A draft may be half done, but it is an object of a size a page can load. */
function refuseUnreadableDraft(definition: unknown): void {
  if (typeof definition !== "object" || definition === null || Array.isArray(definition)) {
    throw invalidInput([{ field: "definition", code: "invalid" }]);
  }
  if (JSON.stringify(definition).length > DRAFT_MAX_LENGTH) {
    throw invalidInput([{ field: "definition", code: "too_long" }]);
  }
}

function fieldErrorOf({ code, stepKey }: DraftProblem) {
  return { field: stepKey ? `steps.${stepKey}` : "definition", code };
}

async function recordPublished(
  ctx: SecurityContext,
  tx: Tx,
  { id, activeVersion, draft }: AuthoredProcess,
): Promise<void> {
  const oldValue = activeVersion ? String(activeVersion.version) : null;
  await history.append(ctx, tx, {
    recordType: "process",
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY" },
    records: [
      {
        recordId: id,
        changes: [{ field: "version", oldValue, newValue: String(draft!.version) }],
      },
    ],
  });
}

const NAME_MAX_LENGTH = 100;
const DESCRIPTION_MAX_LENGTH = 2000;
const DRAFT_MAX_LENGTH = 200_000;

/** What a new process starts from: no trigger, no roles and no steps. */
const EMPTY_DRAFT = { trigger: null, roles: [], steps: [], outcome: null, approval: null };

const history = createRecordHistoryService();
