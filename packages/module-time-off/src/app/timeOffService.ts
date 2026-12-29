import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import { type CalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import {
  type Employees,
  parseTermsSetup,
  SETUP_START_DATE,
  type TermsMovePreview,
  type TermsSetup,
  type TermsSetupInput,
} from "@getbroccoli/sdk/employees";
import type { BankHolidays } from "@getbroccoli/sdk/bankHolidays";
import type { Records } from "@getbroccoli/sdk/records";

import { timeOffPolicyRepository } from "../db";
import {
  isUkCalendar,
  type NewPolicyVersion,
  parseStandardLeavePolicyKey,
  RECORD_ONLY_POLICY,
  type StandardLeavePolicyKey,
  rulesOfVersion,
  STANDARD_LEAVE_POLICIES,
  type TimeOffType,
  type TimeOffTypeIdentityInput,
} from "../domain";
import {
  type AllowanceEngineDependencies,
  type EnsureAllowancesInput,
  ensureAllowancesOf,
  type EnsuredAllowances,
} from "./allowanceEngine";
import { listTimeOffTypes, type TimeOffTypeList } from "./listTimeOffTypes";
import { readTermsTimeOff, type TimeOffWithPolicies } from "./readTermsTimeOff";
import { type LeaveYearBalance, type LeaveYearsInput, readLeaveYears } from "./readLeaveYears";
import { type PersonTimeOff, readPersonTimeOff } from "./readPersonTimeOff";
import { type EmployeeTimeOffType, readTimeOffTypes } from "./readTimeOffTypes";
import { changeType, createType, deleteType } from "./timeOffTypeIdentity";

/** Turning time off on for terms, what people have, and the engine that keeps their allowances. */
/** The setup's terms as sent, each with the annual leave policy it gets; turning time off on checks them. */
export interface TurnOnTimeOffInput extends TermsSetupInput {
  terms: readonly (TermsSetupInput["terms"][number] & { annualLeavePolicyKey: string })[];
}

export interface TimeOffService {
  /**
   * Trusted, for operations that checked their caller, events and jobs: creates each employee's
   * allowance for the current leave year and appends the lines that bring every allowance whose
   * leave year has not ended to its target, in the caller's transaction. Missing employees are
   * skipped, and a repeat appends nothing.
   */
  ensureAllowances: (
    ctx: SecurityContext,
    tx: Tx,
    input: EnsureAllowancesInput,
  ) => Promise<EnsuredAllowances>;
  /**
   * Turns time off on, joining the caller's transaction: sets up each calendar's terms on its working
   * week (`EmployeeSetupService.setUpTerms`), gives each a copy of its standard Annual leave policy
   * and a record-only policy for every other type, makes the default calendar's Annual leave policy
   * Annual leave's default rules, and ensures their people's allowances. Refuses
   * with CONFLICT once any terms have a time off policy.
   */
  turnOnTimeOff: (
    ctx: SecurityContext,
    tx: Tx,
    input: TurnOnTimeOffInput,
  ) => Promise<TurnedOnTimeOff>;
  /** Applies the setup choice only when no terms already have a time off policy. */
  applyTimeOffSetup: (ctx: SecurityContext, tx: Tx, input: TurnOnTimeOffInput) => Promise<void>;
  /**
   * Each employee's time off types for the leave year containing today, or the day the type starts
   * for them when it is later, by id, with their figures; ids outside the caller's time off scope
   * are left out.
   */
  readTimeOffTypes: (
    ctx: SecurityContext,
    input: { employeeIds: readonly string[] },
  ) => Promise<Map<string, EmployeeTimeOffType[]>>;
  /**
   * Each person's rules for every company time off type from today on, marked as their terms' or
   * their own, by id; with `move`, as they would be after it. Ids outside the caller's time off
   * scope are left out.
   */
  readPersonTimeOff: (
    ctx: SecurityContext,
    input: { employeeIds: readonly string[]; move?: TermsMovePreview; from?: CalendarDate },
  ) => Promise<Map<string, PersonTimeOff[]>>;
  /**
   * Each person's balances for the leave years that have not ended, and the one `from` is in, by
   * id; with `move`, as they would be after it. Saves nothing; ids outside the caller's time off
   * scope are left out.
   */
  readLeaveYears: (
    ctx: SecurityContext,
    input: LeaveYearsInput,
  ) => Promise<Map<string, LeaveYearBalance[]>>;
  /** Adds a company time off type; no terms offer it until they get rules for it. Admins only. */
  createType: (ctx: SecurityContext, input: TimeOffTypeIdentityInput) => Promise<TimeOffType>;
  /**
   * Changes a type's name, icon, colour, privacy and default rules, the same in every set of
   * terms; refuses a name another type has, ignoring case, and showing Sickness's reason. Terms
   * already offering the type keep their rules. Admins only.
   */
  changeType: (
    ctx: SecurityContext,
    input: TimeOffTypeIdentityInput & { id: string },
  ) => Promise<TimeOffType>;
  /**
   * Deletes a type with its rules on every terms, its exceptions and allowances; refuses one with
   * time off on record, whatever its status. Admins only.
   */
  deleteType: (ctx: SecurityContext, input: { id: string }) => Promise<void>;
  /** Every time off type for Settings, in list order, and how many people have time off. */
  listTimeOffTypes: (ctx: SecurityContext) => Promise<TimeOffTypeList>;
  /**
   * For each terms id asked: every time off type in list order with the terms' rules covering
   * today or later, oldest first, and their unpublished ones; no rules: not offered. Admins only.
   */
  readTermsTimeOff: (
    ctx: SecurityContext,
    termsIds: readonly string[],
  ) => Promise<Map<string, TimeOffWithPolicies[]>>;
  /**
   * Holds back turning time off on until the caller's transaction ends. Going back to the start
   * takes it before deleting the employees, as turning time off on takes it before their rows.
   */
  lockPolicies: (ctx: SecurityContext, tx: Tx) => Promise<void>;
  /**
   * Back to a fresh workspace's time off when setup or the demo goes back to its start, after the
   * employees: deletes every policy and the company's own types, and restores the seeded types.
   */
  resetTimeOff: (ctx: SecurityContext, tx: Tx) => Promise<void>;
}

/** What turning time off on did; the terms ids are in the order of the input's terms. */
export interface TurnedOnTimeOff extends EnsuredAllowances {
  termsIds: string[];
  createdPatternIds: string[];
}

export function createTimeOffService({
  orm,
  transact,
  logger,
  employees,
  bankHolidays,
  records,
  today = todayInLondon,
}: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  employees: Employees;
  bankHolidays: BankHolidays;
  records: Records;
  today?: () => CalendarDate;
}): TimeOffService {
  const dependencies = { orm, transact, logger };
  const engine = { employees, bankHolidays, today };
  const ensureAllowances: TimeOffService["ensureAllowances"] = (_ctx, tx, input) =>
    ensureAllowancesOf(engine, tx, input);
  const lockPolicies: TimeOffService["lockPolicies"] = async (ctx, tx) => {
    ctx.requireSetupAccess("employees.MANAGE_TERMS");
    await timeOffPolicyRepository(tx).lockPolicies();
  };
  return {
    ensureAllowances,
    async applyTimeOffSetup(ctx, tx, input) {
      if (!(await setUpTimeOffPolicies(engine, ctx, tx, input))) {
        logger.info(
          { userId: ctx.user?.userId },
          "Keeping existing time off policies during setup",
        );
      }
    },
    async turnOnTimeOff(ctx, tx, input) {
      const result = await setUpTimeOffPolicies(engine, ctx, tx, input);
      if (!result) throw new ApplicationError("CONFLICT", "Time off is already on.");
      return result;
    },
    readTimeOffTypes: (ctx, input) => readTimeOffTypes({ transact, employees, today }, ctx, input),
    readPersonTimeOff: (ctx, input) =>
      readPersonTimeOff({ transact, employees, today }, ctx, input),
    readLeaveYears: (ctx, input) =>
      readLeaveYears({ transact, employees, today, timeOff: { ensureAllowances } }, ctx, input),
    createType: (ctx, input) => createType(dependencies, ctx, input),
    changeType: (ctx, input) => changeType(dependencies, ctx, input),
    deleteType: (ctx, input) => deleteType(dependencies, ctx, input),
    listTimeOffTypes: (ctx) => listTimeOffTypes({ transact, today }, ctx),
    readTermsTimeOff: (ctx, termsIds) => readTermsTimeOff({ orm, today }, ctx, termsIds),
    lockPolicies,
    async resetTimeOff(ctx, tx) {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      await timeOffPolicyRepository(tx).deleteAll();
      // Time off goes with its people; a reset leaves none of its notes or comments in history.
      await records.trusted(tx).purgeHistory("time_off");
    },
  };
}

/** Holds the policy lock across checking for existing policies and installing the first ones. */
async function setUpTimeOffPolicies(
  engine: AllowanceEngineDependencies,
  ctx: SecurityContext,
  tx: Tx,
  input: TurnOnTimeOffInput,
): Promise<TurnedOnTimeOff | null> {
  ctx.requireSetupAccess("MANAGE_WORKSPACE");
  const setup = parseTermsSetup(input);
  const annualLeaveKeys = input.terms.map(({ annualLeavePolicyKey }) =>
    parseStandardLeavePolicyKey(annualLeavePolicyKey),
  );
  refuseUkMinimumAbroad(setup, annualLeaveKeys);
  const repository = timeOffPolicyRepository(tx);
  await repository.lockPolicies();
  if (await repository.hasAnyTermsPolicies()) return null;
  const types = await repository.findAllTypes();
  const setUp = await engine.employees.setUpTerms(ctx, tx, setup);
  for (const [index, termsId] of setUp.termsIds.entries()) {
    for (const { id: timeOffTypeId, typeKey } of types) {
      const version =
        typeKey === "annual_leave"
          ? STANDARD_LEAVE_POLICIES[annualLeaveKeys[index]!]
          : RECORD_ONLY_POLICY;
      await givePolicy(tx, { termsId, timeOffTypeId }, version);
    }
  }
  await setAnnualLeaveDefault(tx, types, annualLeaveKeys[defaultTermsIndex(setup)]!);
  const ensured = await ensureAllowancesOf(engine, tx, {
    employeeIds: setUp.memberIds.flat(),
    cause: { kind: "TIME_OFF_TURNED_ON", ref: null },
  });
  const turnedOn = {
    termsIds: setUp.termsIds,
    createdPatternIds: setUp.createdPatternIds,
    ...ensured,
  };
  tx.publish("timeOff.time_off_turned_on", {
    ...turnedOn,
    annualLeavePolicyKeys: annualLeaveKeys,
    locationCount: input.locationTerms.length,
  });
  return turnedOn;
}

/** A new policy for the type with one published version, given to the terms from the setup start. */
async function givePolicy(
  tx: Tx,
  { termsId, timeOffTypeId }: { termsId: string; timeOffTypeId: string },
  version: NewPolicyVersion,
): Promise<void> {
  const repository = timeOffPolicyRepository(tx);
  const timeOffPolicyId = await repository.insertPolicy({ timeOffTypeId });
  const versionId = await repository.insertVersion(timeOffPolicyId, {
    ...version,
    status: "published",
  });
  await repository.insertAssignment({
    versionId,
    owner: { termsId },
    timeOffTypeId,
    timeOffPolicyId,
    startDate: SETUP_START_DATE,
    endDate: null,
  });
}

/** Annual leave, unless it was deleted, offers the default calendar's standard policy from now on. */
async function setAnnualLeaveDefault(
  tx: Tx,
  types: readonly TimeOffType[],
  key: StandardLeavePolicyKey,
): Promise<void> {
  const annualLeave = types.find(({ typeKey }) => typeKey === "annual_leave");
  if (annualLeave) {
    await timeOffPolicyRepository(tx).updateType(annualLeave.id, {
      defaultRules: rulesOfVersion(STANDARD_LEAVE_POLICIES[key]),
    });
  }
}

/**
 * The UK statutory minimum counts bank holidays among its 28 days, which can leave less than
 * another country's own minimum, so setup offers it to UK companies only.
 */
function refuseUkMinimumAbroad(
  { terms }: TermsSetup,
  annualLeaveKeys: readonly StandardLeavePolicyKey[],
): void {
  const abroad = terms.some(({ bankHolidayCalendar }) => !isUkCalendar(bankHolidayCalendar));
  if (abroad && annualLeaveKeys.includes("uk_statutory_minimum")) {
    throw invalidInput([{ field: "annualLeavePolicyKey", code: "invalid" }]);
  }
}

/** Where the default calendar's terms are among the parsed setup's, which always has them. */
function defaultTermsIndex({ terms, defaultBankHolidayCalendar }: TermsSetup): number {
  return terms.findIndex(
    ({ bankHolidayCalendar }) => bankHolidayCalendar === defaultBankHolidayCalendar,
  );
}
