import { ApplicationError, type Logger } from "@getbroccoli/sdk";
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

/** An optional module as Settings › Modules shows it. */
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
  /** Writes an admin's row, replacing a stopped one; refused while an on module needs it. */
  turnOff(ctx: SecurityContext, moduleId: string): Promise<ModuleSwitch>;
  /** Removes its row, whatever the cause; refused while it needs a module that is off. */
  turnOn(ctx: SecurityContext, moduleId: string): Promise<ModuleSwitch>;
}

export function createModuleOffService({
  orm,
  transact,
  logger,
  catalogue,
}: Pick<ModuleDependencies, "orm" | "transact"> & {
  logger: Logger;
  catalogue: readonly CatalogueModule[];
}): ModuleOffService {
  const catalogueIds = new Set(catalogue.map(({ moduleId }) => moduleId));

  const viewsOf = (rows: ReadonlyMap<string, ModuleOffRow>) => {
    const off = modulesOffOf(catalogue, rows);
    return catalogue.map(({ moduleId, origin, dependsOn }): OptionalModuleView => {
      const state = off.get(moduleId);
      return {
        moduleId,
        name: moduleNameOf(moduleId),
        origin,
        needs: dependsOn.filter((id) => catalogueIds.has(id)),
        off: !state
          ? null
          : "row" in state
            ? {
                cause: state.row.cause,
                reason: state.row.reason,
                neededModuleId: null,
                detail: state.row.detail,
                offAt: state.row.offAt,
              }
            : {
                cause: "stopped_working",
                reason: "dependency_off",
                neededModuleId: state.neededModuleId,
                detail: null,
                offAt: null,
              },
      };
    });
  };

  const requireModule = (moduleId: string) => {
    const module = catalogue.find((entry) => entry.moduleId === moduleId);
    if (!module) throw new ApplicationError("NOT_FOUND", "No module has this id.");
    return module;
  };

  const switchModule = async (
    ctx: SecurityContext,
    moduleId: string,
    turn: "off" | "on",
  ): Promise<ModuleSwitch> => {
    ctx.require("TURN_MODULES_ON_AND_OFF");
    const module = requireModule(moduleId);
    const result = await transact(async (tx): Promise<ModuleSwitch> => {
      const repository = moduleOffRepository(tx);
      await repository.lockSwitches();
      const rows = await repository.readAll();
      const views = viewsOf(rows);
      if (turn === "off") {
        const dependent = views.find((view) => view.off === null && view.needs.includes(moduleId));
        if (dependent) {
          throw new ApplicationError(
            "CONFLICT",
            `${moduleNameOf(moduleId)} is needed. ${dependent.name} needs it. Turn off ${dependent.name} first.`,
          );
        }
        if (rows.get(moduleId)?.cause === "turned_off_by_admin") {
          return { optionalModule: views.find((view) => view.moduleId === moduleId)!, changed: false };
        }
        await repository.save({
          moduleId,
          cause: "turned_off_by_admin",
          reason: null,
          digest: null,
          release: null,
          detail: null,
        });
      } else {
        const neededOff = module.dependsOn.find(
          (id) => views.find((view) => view.moduleId === id)?.off,
        );
        if (neededOff) {
          throw new ApplicationError(
            "CONFLICT",
            `${moduleNameOf(moduleId)} needs ${moduleNameOf(neededOff)}. Turn on ${moduleNameOf(neededOff)} first.`,
          );
        }
        if (!(await repository.delete(moduleId))) {
          return { optionalModule: views.find((view) => view.moduleId === moduleId)!, changed: false };
        }
      }
      const switched = viewsOf(await repository.readAll());
      return { optionalModule: switched.find((view) => view.moduleId === moduleId)!, changed: true };
    });
    if (result.changed) logger.info({ moduleId, turn, userId: ctx.user?.userId }, "Module switched");
    return result;
  };

  return {
    async list(ctx) {
      ctx.require("TURN_MODULES_ON_AND_OFF");
      return viewsOf(await moduleOffRepository(orm).readAll());
    },
    turnOff: (ctx, moduleId) => switchModule(ctx, moduleId, "off"),
    turnOn: (ctx, moduleId) => switchModule(ctx, moduleId, "on"),
  };
}
