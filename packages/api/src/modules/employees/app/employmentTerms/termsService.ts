import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import { parseUuid } from "@getbroccoli/sdk";
import { type CalendarDate, coversDate, todayInLondon } from "@getbroccoli/sdk/dates";
import { isForeignKeyViolation, type Orm, type Tx } from "@getbroccoli/sdk/db";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import type { Connection, PageArgs } from "@getbroccoli/sdk/db";
import type { BankHolidayCalendar } from "@getbroccoli/sdk/bankHolidays";
import { type PatternWeek, STANDARD_WEEKS, type TermsPartPort } from "@getbroccoli/sdk/employees";
import type { HistoryLine, RecordOperation } from "@getbroccoli/sdk/records";

import {
  createRecordHistoryReaderService,
  createRecordHistoryService,
} from "../../../../core/records";
import { termsRepository, workingPatternRepository } from "../../db";
import { deleteRefusal, parseTermsName, TermsNameTakenError } from "../../domain";
import { readTermsOverviews, type TermsOverview } from "./readTermsOverviews";
import { termsRecordType } from "./termsRecordType";

/** The terms admins see and manage in Settings: each set with its people, locations and working week. */
export interface TermsService {
  /** Every set of terms, the default first, then by name ignoring case. Admins only. */
  listTerms: (ctx: SecurityContext) => Promise<TermsOverview[]>;
  /** One set of terms; null when none has this id, or the id is not a uuid. Admins only. */
  readTerms: (ctx: SecurityContext, termsId: string) => Promise<TermsOverview | null>;
  /** A set of terms' history, newest first; read as `recordHistory` reads it. */
  readTermsHistory: (
    ctx: SecurityContext,
    termsId: string,
    args: PageArgs,
  ) => Promise<Connection<HistoryLine>>;
  /**
   * Adds terms with an unpublished Mon–Fri week on these bank holidays and no time off offered.
   * Admins only.
   */
  createTerms: (
    ctx: SecurityContext,
    input: { name: string; bankHolidayCalendar: BankHolidayCalendar },
  ) => Promise<TermsOverview>;
  /** Changes the terms' name when given; null is refused, since terms always have one. Admins only. */
  updateTerms: (
    ctx: SecurityContext,
    input: { id: string; name?: string | null },
  ) => Promise<TermsOverview>;
  /**
   * Deletes terms nobody was ever on and no location starts people on, never the default terms;
   * refuses others with CONFLICT saying why. Admins only.
   */
  deleteTerms: (ctx: SecurityContext, input: { id: string }) => Promise<{ deletedTermsId: string }>;
  /**
   * New terms named `name`, inside `tx`, with an unpublished copy of the working week the source
   * terms work today, and what `copyTermsParts` copies; nobody on them and no location, nothing
   * shared with the source. Returns their id. Admins only.
   */
  cloneTerms: (
    ctx: SecurityContext,
    tx: Tx,
    input: { id: string; name: string },
  ) => Promise<string>;
}

export function createTermsService({
  orm,
  transact,
  logger,
  termsParts,
  today = todayInLondon,
}: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  /** What other modules keep on terms, such as time off rules: locked and copied with them. */
  termsParts: readonly TermsPartPort[];
  today?: () => CalendarDate;
}): TermsService {
  const history = createRecordHistoryReaderService(orm, { terms: termsRecordType(orm, today) });
  return {
    async listTerms(ctx) {
      ctx.require("employees.MANAGE_TERMS");
      return readTermsOverviews(orm, today());
    },
    async readTerms(ctx, id) {
      ctx.require("employees.MANAGE_TERMS");
      const termsId = parseUuid(id);
      return termsId ? ((await readOverview(orm, today(), termsId)) ?? null) : null;
    },
    readTermsHistory: (ctx, termsId, args) => history.readHistory(ctx, "terms", termsId, args),

    async createTerms(ctx, { name: givenName, bankHolidayCalendar }) {
      ctx.require("employees.MANAGE_TERMS");
      const name = parseTermsName(givenName);
      const termsId = await refuseTakenName(() =>
        transact(async (tx) => {
          const id = await termsRepository(tx).insert(name);
          await addUnpublishedWeek(tx, id, {
            ...STANDARD_WEEKS.monday_to_friday_7_5_hours,
            bankHolidayCalendar,
          });
          await recordNameChange(ctx, tx, "CREATED", id, { from: null, to: name });
          return id;
        }),
      );
      logger.info({ termsId, bankHolidayCalendar }, "Created terms");
      return (await readOverview(orm, today(), termsId))!;
    },

    async updateTerms(ctx, input) {
      ctx.require("employees.MANAGE_TERMS");
      const termsId = parseTermsId(input.id);
      const name = parseNameChange(input.name);
      const renamed = await refuseTakenName(() =>
        transact(async (tx) => {
          const terms = await termsRepository(tx).lock(termsId);
          if (!terms) {
            throw termsNotFound();
          }
          if (name === undefined || name === terms.name) {
            return false;
          }
          await termsRepository(tx).rename(termsId, name);
          await recordNameChange(ctx, tx, "UPDATED", termsId, { from: terms.name, to: name });
          return true;
        }),
      );
      if (renamed) {
        logger.info({ termsId }, "Renamed terms");
      }
      return (await readOverview(orm, today(), termsId))!;
    },

    async deleteTerms(ctx, input) {
      ctx.require("employees.MANAGE_TERMS");
      const termsId = parseTermsId(input.id);
      try {
        await transact(async (tx) => {
          // The time off rules first, as offering a type takes them: deleting cascades into them.
          for (const part of termsParts) await part.lockForWrites(ctx, tx);
          const terms = await readOverview(tx, today(), termsId);
          if (!terms) {
            throw termsNotFound();
          }
          refuseDeleteWhenBlocked(terms);
          await recordNameChange(ctx, tx, "DELETED", termsId, { from: terms.name, to: null });
          await workingPatternRepository(tx).deleteTermsDrafts(termsId);
          await termsRepository(tx).delete(termsId);
        });
      } catch (error) {
        if (!isForeignKeyViolation(error)) {
          throw error;
        }
        // Someone joined the terms, or a location chose them, after the check: the database refused.
        refuseDeleteWhenBlocked((await readOverview(orm, today(), termsId))!);
        throw error;
      }
      logger.info({ termsId }, "Deleted terms");
      return { deletedTermsId: termsId };
    },

    async cloneTerms(ctx, tx, { id, name: givenName }) {
      ctx.require("employees.MANAGE_TERMS");
      const sourceId = parseTermsId(id);
      const name = parseTermsName(givenName);
      // Not `lock`: offering a type holds the policies, then checks these terms' row by key.
      if (!(await termsRepository(tx).keep(sourceId))) {
        throw termsNotFound();
      }
      const cloneId = await refuseTakenName(() => termsRepository(tx).insert(name));
      // Before the week: editing time off rules holds the policies, then reads working patterns.
      for (const part of termsParts) {
        await part.copy(ctx, tx, { fromTermsId: sourceId, toTermsId: cloneId });
      }
      const week = await weekWorkedOn(tx, sourceId, today());
      if (week) {
        await addUnpublishedWeek(tx, cloneId, week);
      }
      await recordNameChange(ctx, tx, "CREATED", cloneId, { from: null, to: name });
      return cloneId;
    },
  };
}

/** Gives the terms a new pattern whose only version is their unpublished `week`. */
async function addUnpublishedWeek(tx: Tx, termsId: string, week: PatternWeek): Promise<void> {
  const patterns = workingPatternRepository(tx);
  const patternId = await patterns.insertPattern(null);
  await patterns.insertVersion(patternId, { ...week, status: "draft", termsId });
}

/** The week the terms work on `date`; null when they work none. */
async function weekWorkedOn(
  tx: Tx,
  termsId: string,
  date: CalendarDate,
): Promise<PatternWeek | null> {
  const patterns = workingPatternRepository(tx);
  const row = (await patterns.findAssignments({ termsIds: [termsId] })).find((candidate) =>
    coversDate(candidate, date),
  );
  const versions = (await patterns.findPatterns()).flatMap(({ versions: all }) => all);
  return row ? versions.find(({ id }) => id === row.versionId)! : null;
}

const recordHistory = createRecordHistoryService();

/** One set of terms as Settings shows it; undefined when none has the id. */
async function readOverview(
  db: Orm | Tx,
  date: CalendarDate,
  termsId: string,
): Promise<TermsOverview | undefined> {
  return (await readTermsOverviews(db, date, [termsId]))[0];
}

/** Refuses with CONFLICT, naming why, when the terms cannot be deleted. */
function refuseDeleteWhenBlocked({ deleteBlocker, locations }: TermsOverview): void {
  if (deleteBlocker) {
    const names = locations.map(({ name }) => name);
    throw new ApplicationError("CONFLICT", deleteRefusal(deleteBlocker, names));
  }
}

/** One history line on the terms naming them: created (from null), renamed, or deleted (to null). */
async function recordNameChange(
  ctx: SecurityContext,
  tx: Tx,
  operation: RecordOperation,
  termsId: string,
  { from, to }: { from: string | null; to: string | null },
): Promise<void> {
  await recordHistory.append(ctx, tx, {
    recordType: "terms",
    operation,
    cause: { kind: "EDITED_DIRECTLY" },
    records: [{ recordId: termsId, changes: [{ field: "name", oldValue: from, newValue: to }] }],
  });
}

/** The new name, or undefined when left out; terms always have a name, so null is refused. */
function parseNameChange(name: string | null | undefined): string | undefined {
  if (name === null) {
    throw invalidInput([{ field: "name", code: "required" }]);
  }
  return name === undefined ? undefined : parseTermsName(name);
}

function parseTermsId(id: string): string {
  const parsed = parseUuid(id);
  if (!parsed) {
    throw termsNotFound();
  }
  return parsed;
}

async function refuseTakenName<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (error instanceof TermsNameTakenError) {
      throw invalidInput([{ field: "name", code: "taken" }]);
    }
    throw error;
  }
}

function termsNotFound(): ApplicationError {
  return new ApplicationError("NOT_FOUND", "No terms have this id.");
}
