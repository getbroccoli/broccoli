import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { ModuleDependencies, ModuleOptionsReader } from "@getbroccoli/sdk/module";
import { authorOf, type FieldChange, type RecordTypeRegistration } from "@getbroccoli/sdk/records";
import { requireAgentWriteScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { createRecordHistoryService } from "../../records";
import { moduleOptionsRepository } from "../db";
import {
  currentModuleOptionValues,
  type DeclaredIntegerModuleOption,
  type DeclaredModuleOptions,
  type DeclaredTextModuleOption,
  mayChangeModuleOptions,
  type ModuleOptionValueMap,
  moduleRefusalReason,
  parseModuleOptionValues,
} from "../domain";

/**
 * The options modules declare and admins change in Settings. GraphQL and agent tools reach them
 * only through `list` and `update`; each module reads its own through `readerOf`.
 */
export interface ModuleOptionsService {
  /** The loaded modules' options the caller may change, by label; none for anyone else. */
  list: (ctx: SecurityContext) => Promise<ModuleOptionsView[]>;
  /**
   * Changes the options `values` names, by key, unless the module refuses with a reason
   * (`CONFLICT`); a change that changes nothing writes nothing.
   */
  update: (
    ctx: SecurityContext,
    input: { moduleId: string; values: unknown },
  ) => Promise<ModuleOptionsView>;
  /** The module's own reader, which reads its declaration only when it reads. */
  readerOf: (moduleId: string) => ModuleOptionsReader;
  /** Gives every declaring module its row once migrated, so a read always has a row to hold. */
  createMissingRows: () => Promise<void>;
  /** Module options as a record type that keeps history, readable by whoever may change them. */
  recordType: RecordTypeRegistration;
}

/** A module's options with their current values, in the order it declares them. */
export interface ModuleOptionsView {
  /** The module id, the options' record id. */
  id: string;
  moduleId: string;
  label: string;
  options: readonly ModuleOptionView[];
}

export type ModuleOptionView = TextModuleOptionView | IntegerModuleOptionView;

export type TextModuleOptionView = DeclaredTextModuleOption & { value: string };

export type IntegerModuleOptionView = DeclaredIntegerModuleOption & { value: number };

const recordHistory = createRecordHistoryService();

export function createModuleOptionsService({
  orm,
  transact,
  logger,
  declarations,
}: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  /** The loaded modules' declarations by module id, read once they are parsed. */
  declarations: () => ReadonlyMap<string, DeclaredModuleOptions>;
}): ModuleOptionsService {
  /** The current values; a stored value the declaration no longer allows reads its default. */
  const currentOf = (declared: DeclaredModuleOptions, stored: unknown) => {
    const { values, ignored } = currentModuleOptionValues(declared, stored);
    for (const key of ignored) {
      logger.warn(
        { moduleId: declared.moduleId, key, outcome: "stored_value_ignored" },
        "Stored module option ignored",
      );
    }
    return values;
  };
  const viewsOf = async (declared: readonly DeclaredModuleOptions[]) => {
    const stored = await moduleOptionsRepository(orm).findByModules(
      declared.map(({ moduleId }) => moduleId),
    );
    return declared.map((one) => viewOf(one, currentOf(one, stored.get(one.moduleId))));
  };
  return {
    list: (ctx) =>
      viewsOf(
        [...declarations().values()]
          .filter((declared) => mayChangeModuleOptions(ctx, declared))
          .sort((a, b) => a.label.localeCompare(b.label)),
      ),
    async update(ctx, { moduleId, values }) {
      const declared = requireChangeable(ctx, declarations().get(moduleId));
      requireAgentWriteScope(ctx);
      const asked = parseModuleOptionValues(declared, values);
      const { next, changes } = await transact((tx) =>
        saveChange(ctx, tx, { declared, asked, currentOf, logger }),
      );
      if (changes.length > 0) {
        logger.info(
          {
            moduleId,
            keys: keysOf(changes),
            authorKind: authorOf(ctx).kind,
            userId: ctx.user?.userId,
          },
          "Module options changed",
        );
      }
      return viewOf(declared, next);
    },
    readerOf: (moduleId) => ({
      async read(db) {
        const declared = declarations().get(moduleId);
        if (!declared) return {};
        const stored = await moduleOptionsRepository(db).readForShare(moduleId);
        return currentOf(declared, stored);
      },
    }),
    createMissingRows: () => moduleOptionsRepository(orm).insertMissing([...declarations().keys()]),
    recordType: moduleOptionsRecordType(declarations, viewsOf),
  };
}

/** Saves the asked values once the module accepts them, with one history line; a change of nothing writes nothing. */
async function saveChange(
  ctx: SecurityContext,
  tx: Tx,
  {
    declared,
    asked,
    currentOf,
    logger,
  }: {
    declared: DeclaredModuleOptions;
    asked: ModuleOptionValueMap;
    currentOf: (declared: DeclaredModuleOptions, stored: unknown) => ModuleOptionValueMap;
    logger: Logger;
  },
): Promise<{ next: ModuleOptionValueMap; changes: FieldChange[] }> {
  const repository = moduleOptionsRepository(tx);
  const stored = await repository.readForUpdate(declared.moduleId);
  const previous = currentOf(declared, stored);
  const next = { ...previous, ...asked };
  const changes = changesBetween(declared, previous, next);
  if (changes.length === 0) return { next, changes };
  // Frozen copies, so the module cannot change what is saved.
  const reason = await declared.refuseChange?.(tx, {
    previous: Object.freeze({ ...previous }),
    next: Object.freeze({ ...next }),
  });
  if (reason != null) {
    logger.info(
      { moduleId: declared.moduleId, keys: keysOf(changes), outcome: "refused_by_module" },
      "Module options change refused",
    );
    throw new ApplicationError("CONFLICT", moduleRefusalReason(reason));
  }
  await repository.save(declared.moduleId, { ...stored, ...pick(next, changes) });
  await recordHistory.append(ctx, tx, {
    recordType: "module_options",
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY" },
    records: [{ recordId: declared.moduleId, changes }],
  });
  return { next, changes };
}

/** Module options as a record type keyed by module id, readable by whoever may change them. */
function moduleOptionsRecordType(
  declarations: () => ReadonlyMap<string, DeclaredModuleOptions>,
  viewsOf: (declared: readonly DeclaredModuleOptions[]) => Promise<ModuleOptionsView[]>,
): RecordTypeRegistration {
  const mayChange = (ctx: SecurityContext, id: string) => {
    const declared = declarations().get(id);
    return declared ? mayChangeModuleOptions(ctx, declared) : ctx.can("MANAGE_MODULE_OPTIONS");
  };
  return {
    graphqlType: "ModuleOptions",
    canonicalId: (recordId) => recordId || null,
    loadRecords: async (ids) => {
      const declared = ids.flatMap((id) => declarations().get(id) ?? []);
      return new Map((await viewsOf(declared)).map((view) => [view.id, view]));
    },
    // A module no longer loaded keeps its history, which only an admin reads.
    readableIds: (ctx, ids) => Promise.resolve(new Set(ids.filter((id) => mayChange(ctx, id)))),
    editableIds: (ctx, ids) =>
      Promise.resolve(new Set(ids.filter((id) => declarations().has(id) && mayChange(ctx, id)))),
    editableFields: ["valuesJson"],
  };
}

/** The module's declaration when the caller may change it; else not found for an admin, forbidden for others. */
function requireChangeable(
  ctx: SecurityContext,
  declared: DeclaredModuleOptions | undefined,
): DeclaredModuleOptions {
  if (declared && mayChangeModuleOptions(ctx, declared)) return declared;
  if (!declared && ctx.can("MANAGE_MODULE_OPTIONS")) {
    throw new ApplicationError("NOT_FOUND", "No module with settings has this id.");
  }
  throw new ApplicationError("FORBIDDEN", "You can't change this module's settings.");
}

function changesBetween(
  declared: DeclaredModuleOptions,
  previous: ModuleOptionValueMap,
  next: ModuleOptionValueMap,
): FieldChange[] {
  return declared.options
    .filter(({ key }) => previous[key] !== next[key])
    .map(({ key }) => ({
      field: key,
      oldValue: String(previous[key]),
      newValue: String(next[key]),
    }));
}

function pick(values: ModuleOptionValueMap, changes: readonly FieldChange[]): ModuleOptionValueMap {
  return Object.fromEntries(changes.map(({ field }) => [field, values[field]!]));
}

function keysOf(changes: readonly FieldChange[]): string[] {
  return changes.map(({ field }) => field);
}

function viewOf(declared: DeclaredModuleOptions, values: ModuleOptionValueMap): ModuleOptionsView {
  return {
    id: declared.moduleId,
    moduleId: declared.moduleId,
    label: declared.label,
    options: declared.options.map(
      (option) => ({ ...option, value: values[option.key] }) as ModuleOptionView,
    ),
  };
}
