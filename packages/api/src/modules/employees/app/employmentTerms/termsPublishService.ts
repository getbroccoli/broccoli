import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import { parseUuid } from "@getbroccoli/sdk";
import { type CalendarDate, todayInLondon } from "@getbroccoli/sdk/dates";
import type { Tx } from "@getbroccoli/sdk/db";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { ProfileDefinitions, SecurityContext } from "@getbroccoli/sdk/security";
import {
  type AssignmentOwner,
  type Employee,
  existingTerms,
  isSameOwner,
  parseChangeDate,
  parseDateField,
  type PartReach,
  type TermsPartPort,
  sortByName,
  type TrustedEmployees,
} from "@getbroccoli/sdk/employees";

import { employmentRepository, termsRepository } from "../../db";
import { createEmployeesHandle } from "../employeesHandle";
import { readTermsOverviews, type TermsOverview } from "./readTermsOverviews";
import { createWorkingPatternService } from "./workingPatternService";

/** Publishing a set of terms: their unpublished working week and every part's drafts together. */
export interface TermsPublishService {
  /** What Publish on the terms would do from `from`: every owner it reaches, these terms first. Admins only. */
  readPublishSuggestions(
    ctx: SecurityContext,
    input: { termsId: string; from: string },
  ): Promise<PublishSuggestions>;
  /**
   * Publishes the week and every part's drafts and gives them to `owners` from `startDate`, in one
   * transaction; returns the terms after.
   */
  publishTerms(ctx: SecurityContext, input: PublishTermsInput): Promise<TermsOverview>;
  /** The terms among `termsIds` with a part's draft saved and not published; the week is on the terms. Admins only. */
  readTermsWithUnpublishedParts(
    ctx: SecurityContext,
    termsIds: readonly string[],
  ): Promise<ReadonlySet<string>>;
}

/** What Publish on a set of terms would do from a date. */
export interface PublishSuggestions {
  /**
   * These terms first, then every other owner it reaches, each named, with the versions it gets
   * and whom they reach.
   */
  owners: { owner: AssignmentOwner; name: string; versionIds: string[]; reached: Employee[] }[];
}

/** What Publish on terms asks for. */
export interface PublishTermsInput {
  termsId: string;
  versions: readonly { id: string; revision: number }[];
  startDate: string;
  owners: readonly { employeeId?: string | null; termsId?: string | null }[];
}

export function createTermsPublishService({
  orm,
  transact,
  logger,
  termsParts,
  profiles,
  today = todayInLondon,
}: Pick<ModuleDependencies, "orm" | "transact" | "logger"> & {
  /** What other modules keep on terms, such as time off rules, published with the week. */
  termsParts: readonly TermsPartPort[];
  /** The build's permission profiles, for the employees handle. */
  profiles: ProfileDefinitions;
  today?: () => CalendarDate;
}): TermsPublishService {
  const employees = createEmployeesHandle({ orm, profiles: () => profiles });
  const workingPatterns = createWorkingPatternService({ transact, logger, today });
  return {
    async readPublishSuggestions(ctx, input) {
      ctx.require("employees.MANAGE_TERMS");
      const from = parseDateField("from", input.from);
      return transact(async (tx) => {
        for (const part of termsParts) await part.lockForReads(tx);
        const termsId = await existingTerms(employees.trusted(tx), input.termsId);
        const week = await workingPatterns.readPublish(tx, { termsId, from });
        const reaches: PartReach[] = (week?.owners ?? []).map(({ owner, reachedIds }) => ({
          owner,
          versionId: week!.version.id,
          reachedIds,
        }));
        for (const part of termsParts) {
          reaches.push(...(await part.readPublishSuggestions(tx, { termsId, from })));
        }
        return {
          owners: await nameOwners(employees.trusted(tx), tx, reachedOwners(termsId, reaches)),
        };
      });
    },

    async publishTerms(ctx, input) {
      ctx.require("employees.MANAGE_TERMS");
      const from = parseChangeDate(input.startDate, today());
      const owners = parseOwners(input.owners);
      const result = await transact(async (tx) => {
        // Employments first, as bookings take them: a terms change commits before this reads who is
        // on the terms, so nobody moving onto them is left out of a part's checks.
        await employmentRepository(tx).lockForReads();
        for (const part of termsParts) await part.lockForWrites(ctx, tx);
        const termsId = await existingTerms(employees.trusted(tx), input.termsId);
        const week = await workingPatterns.readPublish(tx, { termsId, from });
        const parts = [];
        for (const part of termsParts) parts.push(await part.planPublish(tx, { termsId, from }));
        // Revisions first: a draft saved again is reported as such, before what it would change.
        refuseChangedVersions(input.versions, [
          ...(week ? [week.version] : []),
          ...parts.flatMap(({ versions }) => versions),
        ]);
        for (const part of parts) await part.refuse(owners);
        refuseUnsuggestedOwners(owners, [
          { termsId },
          ...(week?.owners.map(({ owner }) => owner) ?? []),
          ...parts.flatMap((part) => part.owners),
        ]);
        const weekEmployeeIds = week
          ? (await workingPatterns.publish(ctx, tx, { termsId, from, owners })).employeeIds
          : [];
        const counts = [];
        for (const part of parts) {
          counts.push(await part.apply(ctx, tx, { owners, from, weekEmployeeIds }));
        }
        const versionCount =
          (week ? 1 : 0) + parts.reduce((sum, part) => sum + part.versions.length, 0);
        return { termsId, versionCount, ...sumCounts(counts) };
      });
      logger.info(
        { ...result, startDate: from, ownerCount: owners.length },
        "Published terms' drafts",
      );
      return (await readTermsOverviews(orm, today(), [result.termsId]))[0]!;
    },

    async readTermsWithUnpublishedParts(ctx, termsIds) {
      ctx.require("employees.MANAGE_TERMS");
      const termsWithDrafts = new Set<string>();
      for (const part of termsParts) {
        for (const id of await part.readUnpublishedTermsIds(orm, termsIds)) termsWithDrafts.add(id);
      }
      return termsWithDrafts;
    },
  };
}

/** Refuses, with CONFLICT, a publish of versions other than the terms' unpublished ones as they are now. */
function refuseChangedVersions(
  asked: readonly { id: string; revision: number }[],
  current: readonly { id: string; revision: number }[],
) {
  if (current.length === 0) {
    throw new ApplicationError("CONFLICT", "These terms have nothing to publish.");
  }
  const same =
    asked.length === current.length &&
    current.every(({ id, revision }) =>
      asked.some((version) => version.id === id && version.revision === revision),
    );
  if (!same) {
    throw new ApplicationError(
      "CONFLICT",
      "The unpublished changes on these terms changed since you opened them.",
    );
  }
}

/** Refuses an owner Publish does not suggest as invalid input. */
function refuseUnsuggestedOwners(
  owners: readonly AssignmentOwner[],
  suggested: readonly AssignmentOwner[],
) {
  if (owners.some((owner) => !suggested.some((known) => isSameOwner(known, owner)))) {
    throw invalidInput([{ field: "owners", code: "not_using_policy" }]);
  }
}

/** Each part's counts added up by name, for the publish log. */
function sumCounts(counts: readonly Record<string, number>[]): Record<string, number> {
  const sums: Record<string, number> = {};
  for (const count of counts) {
    for (const [name, value] of Object.entries(count)) sums[name] = (sums[name] ?? 0) + value;
  }
  return sums;
}

interface ReachedOwner {
  owner: AssignmentOwner;
  versionIds: string[];
  reachedIds: Set<string>;
}

/** These terms first, then every other owner, each with the versions it gets and whom they reach. */
function reachedOwners(termsId: string, reaches: readonly PartReach[]): ReachedOwner[] {
  const owners: ReachedOwner[] = [{ owner: { termsId }, versionIds: [], reachedIds: new Set() }];
  for (const { owner, versionId, reachedIds } of reaches) {
    const known = owners.find((entry) => isSameOwner(entry.owner, owner));
    const entry = known ?? { owner, versionIds: [], reachedIds: new Set<string>() };
    entry.versionIds.push(versionId);
    for (const id of reachedIds) entry.reachedIds.add(id);
    if (!known) owners.push(entry);
  }
  return owners;
}

/** The owners with their names and the people they reach, by name. */
async function nameOwners(
  employees: TrustedEmployees,
  tx: Tx,
  owners: readonly ReachedOwner[],
): Promise<PublishSuggestions["owners"]> {
  const termsNames = await termsRepository(tx).findNames(
    owners.flatMap(({ owner }) => ("termsId" in owner ? [owner.termsId] : [])),
  );
  const people = await employees.read(
    owners.flatMap(({ owner, reachedIds }) => [
      ...("employeeId" in owner ? [owner.employeeId] : []),
      ...reachedIds,
    ]),
  );
  return owners.map(({ owner, versionIds, reachedIds }) => ({
    owner,
    name:
      "termsId" in owner
        ? termsNames.get(owner.termsId)!
        : `${people.get(owner.employeeId)!.firstName} ${people.get(owner.employeeId)!.lastName}`,
    versionIds,
    reached: sortByName([...reachedIds].flatMap((id) => people.get(id) ?? [])),
  }));
}

/** The owners Publish is asked for: each names one employee or one set of terms. */
function parseOwners(owners: PublishTermsInput["owners"]): AssignmentOwner[] {
  return owners.map(({ employeeId, termsId }) => {
    const employee = employeeId ? parseUuid(employeeId) : null;
    const terms = termsId ? parseUuid(termsId) : null;
    // Exactly one id, and every id given well formed: a bad one is never read as absent.
    if (
      Boolean(employeeId) === Boolean(termsId) ||
      (employeeId && !employee) ||
      (termsId && !terms)
    ) {
      throw invalidInput([{ field: "owners", code: "invalid" }]);
    }
    return employee ? { employeeId: employee } : { termsId: terms! };
  });
}
