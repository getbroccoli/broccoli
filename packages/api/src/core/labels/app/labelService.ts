import { ApplicationError, parseUuid, type Logger } from "@getbroccoli/sdk";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import {
  recordPropertyReach,
  type Label,
  type Records,
  type RecordType,
  type RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { transactor } from "../../db";
import { createEventBus } from "../../events";
import { readableRecordValue } from "../../records";
import { isLabelNameTaken, labelRepository, recordLabelRepository, type StoredLabel } from "../db";
import {
  labelColour,
  labelDescription,
  labelName,
  labelOf,
  MAX_LABELS,
  nextColour,
  type LabelDetails,
} from "../domain";
import {
  createRecordLabelService,
  type LabelRecord,
  type RecordLabelService,
} from "./recordLabelService";

/** The instance's shared catalogue and the labels assigned to individual records. */
export interface LabelService extends Omit<RecordLabelService, "requireChange"> {
  list: (ctx: SecurityContext, options: { includeArchived?: boolean }) => Promise<Label[]>;
  create: (
    ctx: SecurityContext,
    input: LabelDetails & { name: string; record?: LabelRecord },
  ) => Promise<Label>;
  update: (
    ctx: SecurityContext,
    input: LabelDetails & { id: string; archived?: boolean },
  ) => Promise<Label>;
  countByLabel: (ctx: SecurityContext) => Promise<Map<string, number>>;
}

interface LabelDependencies {
  orm: Orm;
  logger: Logger;
  recordTypes: RecordTypeRegistry;
  transact?: Transact;
  securityForWrite: Records["securityForWrite"];
}

export function createLabelService(dependencies: LabelDependencies): LabelService {
  const { orm, logger, recordTypes } = dependencies;
  const transact = dependencies.transact ?? transactor(orm, createEventBus(logger));
  const { requireChange, ...records } = createRecordLabelService({ ...dependencies, transact });
  return {
    ...records,
    list: async (ctx, { includeArchived = false }) => {
      if (!ctx.user && !ctx.isSystem)
        throw new ApplicationError("UNAUTHENTICATED", "Sign in to continue.");
      return (await labelRepository(orm).list(includeArchived)).map(labelOf);
    },
    countByLabel: async (ctx) => {
      ctx.require("MANAGE_LABELS");
      const repository = recordLabelRepository(orm);
      const scoped = Object.entries(recordTypes).flatMap(([type, registration]) =>
        registration && "permissions" in registration && registration.property
          ? [
              {
                type: type as RecordType,
                property: registration.property,
                object: registration.permissions.object,
              },
            ]
          : [],
      );
      const counts = await repository.countByLabel(scoped.map(({ type }) => type));
      for (const { type, property, object } of scoped) {
        const assignments = await repository.assignments(type);
        if (assignments.length === 0) continue;
        const [reach, rows] = await Promise.all([
          recordPropertyReach(ctx, property, object, "read"),
          property.readRecords([...new Set(assignments.map(({ recordId }) => recordId))]),
        ]);
        for (const { recordId, labelId } of assignments) {
          const row = rows.get(recordId);
          if (row && readableRecordValue(reach, row)) {
            counts.set(labelId, (counts.get(labelId) ?? 0) + 1);
          }
        }
      }
      return counts;
    },
    create: (ctx, { name, colour, description, record }) =>
      writeLabel(logger, "create", {}, async () => {
        if (record) await requireChange(ctx, record);
        else ctx.require("MANAGE_LABELS");
        const nameToStore = labelName(name);
        return transact(async (tx) => {
          const repository = labelRepository(tx);
          await repository.lockCatalogue();
          const existing = await repository.findByName(nameToStore);
          if (existing) throw duplicateName(`A label named “${existing.name}” already exists.`);
          if ((await repository.count()) >= MAX_LABELS) {
            const message = `You can have up to ${MAX_LABELS} labels.`;
            throw new ApplicationError("INVALID_INPUT", message, [
              { field: "name", code: "limit", message },
            ]);
          }
          return repository.insert({
            name: nameToStore,
            colour:
              record || colour === undefined
                ? nextColour((await repository.latest())?.colour)
                : labelColour(colour),
            description: record || description == null ? null : labelDescription(description),
            createdBy: ctx.user?.userId ?? null,
          });
        });
      }),
    update: (ctx, { id, name, colour, description, archived }) => {
      const labelId = parseUuid(id) ?? undefined;
      return writeLabel(logger, "update", { labelId }, () =>
        transact(async (tx) => {
          ctx.require("MANAGE_LABELS");
          const repository = labelRepository(tx);
          await repository.lockCatalogue();
          const current = labelId && (await repository.findForChange(labelId));
          if (!current) throw new ApplicationError("NOT_FOUND", "Label not found.");
          return repository.update(current.id, {
            name: name === undefined ? current.name : labelName(name),
            colour: colour === undefined ? current.colour : labelColour(colour),
            description:
              description === undefined
                ? current.description
                : description === null
                  ? null
                  : labelDescription(description),
            archivedAt:
              archived === undefined
                ? current.archivedAt
                : archived
                  ? (current.archivedAt ?? new Date())
                  : null,
          });
        }),
      );
    },
  };
}

/** Both writes report persisted outcomes and translate the case-insensitive uniqueness constraint. */
async function writeLabel(
  logger: Logger,
  operation: "create" | "update",
  ids: { labelId?: string },
  write: () => Promise<StoredLabel>,
): Promise<Label> {
  try {
    const row = await write();
    logger.info({ operation, labelId: row.id, archived: row.archivedAt !== null }, "Label saved");
    return labelOf(row);
  } catch (error) {
    const refusal = isLabelNameTaken(error) ? duplicateName() : error;
    if (refusal instanceof ApplicationError) {
      logger.warn({ operation, ...ids, code: refusal.code }, "Label write refused");
    } else {
      logger.error({ operation, ...ids }, "Label write failed");
    }
    throw refusal;
  }
}

function duplicateName(message = "A label with this name already exists.") {
  return new ApplicationError("INVALID_INPUT", message, [
    { field: "name", code: "taken", message: "A label with this name already exists." },
  ]);
}
