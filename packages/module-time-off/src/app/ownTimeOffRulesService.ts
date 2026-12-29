import { invalidInput } from "@getbroccoli/sdk";
import { type CalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import type { Records } from "@getbroccoli/sdk/records";
import {
  cancelOwnChange,
  type Employees,
  ownStretchOn,
  withoutOwnStretches,
  withOwnStretch,
} from "@getbroccoli/sdk/employees";

import { parseRules, type TimeOffRulesInput, versionFromRules } from "../domain";
import {
  type Applied,
  changeOwnRules,
  type ChangeStart,
  type OwnRulesInput,
} from "./changeOwnRules";
import { NOT_OFFERED, type OwnRules } from "./ownRulesStore";
import { type OwnRulesPreview, previewOwnRules } from "./previewOwnRules";
import type { TimeOffService } from "./timeOffService";

/**
 * A person's own rules for one time off type on top of their terms: set or changed from a date,
 * the type stopped for them alone, given back to the terms from a date, and a change that has not
 * started cancelled. Each keeps the person's allowances and adds a line to their history. Admins
 * only.
 */
export interface OwnTimeOffRulesService {
  /**
   * The person's own rules for the type from `startDate`, until their next own rules or
   * open-ended; how the type counts changes only from the start of a leave year.
   */
  setOwnRules: (
    ctx: SecurityContext,
    input: OwnRulesInput & { rules: TimeOffRulesInput },
  ) => Promise<void>;
  /** The person's balances of the type before and after `setOwnRules`, with its refusals; saves nothing. */
  previewOwnRules: (
    ctx: SecurityContext,
    input: OwnRulesInput & { rules: TimeOffRulesInput },
  ) => Promise<OwnRulesPreview>;
  /**
   * Stops offering the type to the person from `startDate`, whether their terms or their own rules
   * offer it, until their next own change; INVALID_INPUT when nothing offers it then, CONFLICT
   * while that leaves their booked time off of the type without rules.
   */
  stopOffering: (ctx: SecurityContext, input: OwnRulesInput) => Promise<void>;
  /**
   * Their terms' rules for the type from `startDate`: own rules covering it end the day before,
   * later ones go. CONFLICT while that leaves their booked time off of the type without rules.
   */
  useTermsRules: (ctx: SecurityContext, input: OwnRulesInput) => Promise<void>;
  /**
   * Removes an own-rules change starting on `startDate` after today: new own rules, a change to
   * them, or a return to the terms. CONFLICT otherwise, or while that leaves their booked time
   * off of the type without rules.
   */
  cancelOwnRulesChange: (ctx: SecurityContext, input: OwnRulesInput) => Promise<void>;
}

export function createOwnTimeOffRulesService({
  transact,
  logger,
  timeOff,
  employees,
  records,
  today = todayInLondon,
}: Pick<ModuleDependencies, "transact" | "logger"> & {
  timeOff: Pick<TimeOffService, "ensureAllowances">;
  employees: Employees;
  records: Records;
  today?: () => CalendarDate;
}): OwnTimeOffRulesService {
  const dependencies = { logger, today, timeOff, employees, records };
  const change = (
    ctx: SecurityContext,
    input: OwnRulesInput,
    apply: (start: ChangeStart) => Applied,
    options?: { cancel: boolean },
  ) => transact((tx) => changeOwnRules(dependencies, ctx, tx, input, apply, options));
  return {
    async setOwnRules(ctx, input) {
      ctx.require("timeOff.MANAGE_SETTINGS");
      const changed = await change(ctx, input, settingRules(input.rules));
      logger.info(changed, "Set own time off rules");
    },

    async previewOwnRules(ctx, input) {
      ctx.require("timeOff.MANAGE_SETTINGS");
      const apply = settingRules(input.rules);
      return previewOwnRules({ ...dependencies, transact }, ctx, input, apply);
    },

    async stopOffering(ctx, input) {
      ctx.require("timeOff.MANAGE_SETTINGS");
      const changed = await change(ctx, input, ({ stretches, from, onDate }) => {
        if (!onDate) {
          throw invalidInput([{ field: "timeOffTypeId", code: "not_offered" }]);
        }
        return {
          stretches: withOwnStretch<OwnRules>(stretches, from, NOT_OFFERED),
          before: ownStretchOn(stretches, from)?.value ?? null,
          after: NOT_OFFERED,
        };
      });
      logger.info(changed, "Stopped offering a time off type to a person");
    },

    async useTermsRules(ctx, input) {
      ctx.require("timeOff.MANAGE_SETTINGS");
      const changed = await change(ctx, input, ({ stretches, from }) => ({
        stretches: withoutOwnStretches(stretches, from),
        before:
          (ownStretchOn(stretches, from) ?? stretches.find(({ startDate }) => startDate > from))
            ?.value ?? null,
        after: null,
      }));
      logger.info(changed, "Put a person back on the terms' rules");
    },

    async cancelOwnRulesChange(ctx, input) {
      ctx.require("timeOff.MANAGE_SETTINGS");
      const changed = await change(
        ctx,
        input,
        ({ stretches, from }) => {
          const { stretches: kept, cancelled } = cancelOwnChange(stretches, from, today());
          return { stretches: kept, before: cancelled, cancelled: true };
        },
        { cancel: true },
      );
      logger.info(changed, "Cancelled an own time off rules change");
    },
  };
}

/** The change that gives a person these rules from its date. */
function settingRules(input: TimeOffRulesInput): (start: ChangeStart) => Applied {
  const rules = parseRules(input);
  return ({ stretches, from, onDate }) => {
    const before = ownStretchOn(stretches, from)?.value ?? null;
    const after = versionFromRules(rules, onDate);
    return { stretches: withOwnStretch(stretches, from, after), before, after };
  };
}
