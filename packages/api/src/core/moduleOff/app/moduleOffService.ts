import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { moduleOffRepository } from "../db";
import {
  type CatalogueModule,
  type ModuleOffCause,
  type ModuleOffRow,
  type ModuleOrigin,
  type ModuleStopReason,
  moduleNameOf,
  modulesOffOf,
} from "../domain";

/** An optional module as Settings › Manage modules shows it. */
export interface OptionalModuleView {
  moduleId: string;
  name: string;
  origin: ModuleOrigin;
  /** The catalogue modules it depends on; core modules are always on. */
  needs: string[];
  off: ModuleOffView | null;
}

export interface ModuleOffView {
  cause: ModuleOffCause;
  reason: ModuleStopReason | null;
  /** For `dependency_off`: the needed module that is off. */
  neededModuleId: string | null;
  detail: string | null;
  /** Null for `dependency_off`, which no row holds. */
  offAt: Date | null;
}

/** `changed` is false when the module was already in that state. */
export interface ModuleSwitch {
  optionalModule: OptionalModuleView;
  changed: boolean;
}

/**
 * Turns optional modules off and on. A switch takes effect at the next start, which the caller
 * requests when `changed`.
 */
export interface ModuleOffService {
  /** Every catalogue module, in catalogue order. */
  list(ctx: SecurityContext): Promise<OptionalModuleView[]>;
  /**
   * Writes an admin's row, replacing a stopped one; refused while an on module needs it or a
   * process uses its fields.
   */
  turnOff(ctx: SecurityContext, moduleId: string): Promise<ModuleSwitch>;
  /** Removes its row, whatever the cause; refused while it needs a module that is off. */
  turnOn(ctx: SecurityContext, moduleId: string): Promise<ModuleSwitch>;
}

export function createModuleOffService({
  orm,
  transact,
  logger,
  catalogue,
  processesUsingFieldsOf,
}: Pick<ModuleDependencies, "orm" | "transact"> & {
  logger: Logger;
  catalogue: readonly CatalogueModule[];
  /** The keys of the processes that use the module's custom fields, which must stay declared. */
  processesUsingFieldsOf: (tx: Tx, moduleId: string) => Promise<string[]>;
}): ModuleOffService {
  const switchModule = async (
    ctx: SecurityContext,
    moduleId: string,
    turn: "off" | "on",
  ): Promise<ModuleSwitch> => {
    ctx.require("TURN_MODULES_ON_AND_OFF");
    const module = catalogue.find((entry) => entry.moduleId === moduleId);
    if (!module) throw new ApplicationError("NOT_FOUND", "No module has this id.");
    const result = await transact(async (tx): Promise<ModuleSwitch> => {
      const repository = moduleOffRepository(tx);
      await repository.lockSwitches();
      const views = viewsOf(catalogue, await repository.readAll());
      const changed =
        turn === "off"
          ? await turnOffIn(repository, views, moduleId, () => processesUsingFieldsOf(tx, moduleId))
          : await turnOnIn(repository, views, module);
      const after = changed ? viewsOf(catalogue, await repository.readAll()) : views;
      return { optionalModule: after.find((view) => view.moduleId === moduleId)!, changed };
    });
    if (result.changed)
      logger.info({ moduleId, turn, userId: ctx.user?.userId }, "Module switched");
    return result;
  };

  return {
    async list(ctx) {
      ctx.require("TURN_MODULES_ON_AND_OFF");
      return viewsOf(catalogue, await moduleOffRepository(orm).readAll());
    },
    turnOff: (ctx, moduleId) => switchModule(ctx, moduleId, "off"),
    turnOn: (ctx, moduleId) => switchModule(ctx, moduleId, "on"),
  };
}

type Repository = ReturnType<typeof moduleOffRepository>;

/** Saves an admin row; false when the admin had already turned it off. */
async function turnOffIn(
  repository: Repository,
  views: readonly OptionalModuleView[],
  moduleId: string,
  processesUsingFields: () => Promise<string[]>,
): Promise<boolean> {
  const dependent = views.find((view) => view.off === null && view.needs.includes(moduleId));
  if (dependent) {
    throw new ApplicationError(
      "CONFLICT",
      `${moduleNameOf(moduleId)} is needed. ${dependent.name} needs it. Turn off ${dependent.name} first.`,
    );
  }
  if (views.find((view) => view.moduleId === moduleId)?.off?.cause === "turned_off_by_admin") {
    return false;
  }
  const [process] = await processesUsingFields();
  if (process) {
    throw new ApplicationError(
      "CONFLICT",
      `${moduleNameOf(moduleId)} must stay on while process ${process} uses its fields.`,
    );
  }
  await repository.save({
    moduleId,
    cause: "turned_off_by_admin",
    reason: null,
    digest: null,
    release: null,
    detail: null,
  });
  return true;
}

/** Removes its row, whatever the cause; false when it had none. */
async function turnOnIn(
  repository: Repository,
  views: readonly OptionalModuleView[],
  module: CatalogueModule,
): Promise<boolean> {
  const neededOff = module.dependsOn.find((id) => views.find((view) => view.moduleId === id)?.off);
  if (neededOff) {
    const needed = moduleNameOf(neededOff);
    throw new ApplicationError(
      "CONFLICT",
      `${moduleNameOf(module.moduleId)} needs ${needed}. Turn on ${needed} first.`,
    );
  }
  return repository.delete(module.moduleId);
}

function viewsOf(
  catalogue: readonly CatalogueModule[],
  rows: ReadonlyMap<string, ModuleOffRow>,
): OptionalModuleView[] {
  const catalogueIds = new Set(catalogue.map(({ moduleId }) => moduleId));
  const off = modulesOffOf(catalogue, rows);
  return catalogue.map(({ moduleId, origin, dependsOn }) => {
    const state = off.get(moduleId);
    return {
      moduleId,
      name: moduleNameOf(moduleId),
      origin,
      needs: dependsOn.filter((id) => catalogueIds.has(id)),
      off: state ? offViewOf(state) : null,
    };
  });
}

function offViewOf(state: { row: ModuleOffRow } | { neededModuleId: string }): ModuleOffView {
  if ("neededModuleId" in state) {
    return {
      cause: "stopped_working",
      reason: "dependency_off",
      neededModuleId: state.neededModuleId,
      detail: null,
      offAt: null,
    };
  }
  const { cause, reason, detail, offAt } = state.row;
  return { cause, reason, neededModuleId: null, detail, offAt };
}
