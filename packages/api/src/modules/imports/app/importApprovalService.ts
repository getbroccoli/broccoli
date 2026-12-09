import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  type AddApprovedPeople,
  createOwnerService,
  createSetupStepService,
  type SetupFinish,
  type SetupInvite,
} from "../../../core/instance";
import {
  createEmployeeSetupService,
  type EmployeeInviteService,
  type ImportedEmployees,
  parseNewEmployee,
} from "../../employees";
import { lockImport } from "../db";
import {
  type ImportApprovalCondition,
  isReading,
  ownerNameFrom,
  setupInvitees,
  toNewEmployeeInput,
} from "../domain";
import { type ImportReview, readImportReview } from "./importReview";
import { requireImportAccess } from "./requireImportAccess";

const setupSteps = createSetupStepService();
const employeeSetup = createEmployeeSetupService();
const owners = createOwnerService();

/** What adding the approved people did, published once it commits. */
export interface AddedPeople extends ImportedEmployees {
  /** The import employees that were selected, by their records and photo. */
  selected: { recordIds: string[]; photoFileId: string | null }[];
  /** The employee the owner's user was linked to; null for none. */
  ownerEmployeeId: string | null;
  invitedEmployeeIds: string[];
}

/** Invites the people the owner chose as setup finishes; the employees module provides it. */
export type SetupInvites = Pick<EmployeeInviteService, "sendAtSetup">;

/** A module's part of finishing setup: the choice its own setup page made. */
export interface SetupPart {
  /** The key of its choice in what finishing setup sends, such as the module's id. */
  key: string;
  /** Checks the choice, refusing it as invalid input, and returns how to apply it in setup's transaction. */
  prepare(choice: unknown): (ctx: SecurityContext, tx: Tx) => Promise<void>;
}

/** The owner's approval of the reviewed import, the people it adds, and reopening the review. */
export interface ImportApprovalService {
  /**
   * Approves the import; the last setup step adds its people (`addApprovedPeople`). Refused while a file is being mapped, when
   * the import no longer matches `version`, the `version` of `reads.readReview` the owner reviewed, and under `onlyIf`'s condition.
   */
  approveImport: (
    ctx: SecurityContext,
    version: string,
    onlyIf?: ImportApprovalCondition | null,
  ) => Promise<void>;
  /**
   * Turns the ready import employees that are not left out into employees, with the values, photo
   * and manager review shows, joining `tx`, in which the caller completes setup; links the owner's
   * user to the person they said they are and invites the people they chose. Returns the invites.
   */
  addApprovedPeople: AddApprovedPeople;
  /** Logs the people added, the owner's link and the invites once they are committed. */
  reportAddedPeople: (added: AddedPeople) => void;
  /**
   * Takes setup from the owner or ready step back to the import step, so the owner can change
   * the review; does nothing elsewhere. Leaving a demo started instead of the import deletes its people.
   */
  reopenReview: (ctx: SecurityContext) => Promise<void>;
}

export function createImportApprovalService({
  transact,
  logger,
  invites,
  setupParts,
  deleteAllEmployees,
}: Pick<ModuleDependencies, "transact" | "logger"> & {
  invites: SetupInvites;
  /** The parts of the modules the build runs; a choice for any other is refused. */
  setupParts: readonly SetupPart[];
  /** Deletes every employee and what goes with them, such as the terms' time off policies. */
  deleteAllEmployees: (ctx: SecurityContext, tx: Tx) => Promise<void>;
}): ImportApprovalService {
  return {
    async approveImport(ctx, version, onlyIf) {
      requireImportAccess(ctx);
      let peopleCount = 0;
      try {
        const approved = await transact(async (tx) => {
          // The step move locks the instance row, so a concurrent Approve waits and then finds
          // the step moved.
          if (!(await setupSteps.approveImportStep(ctx, tx))) {
            return false;
          }
          const imports = await lockImport(tx);
          if (isReading(await imports.listSources())) {
            throw new ApplicationError("CONFLICT", "Files are still being read.");
          }
          const review = await readImportReview(ctx, tx);
          if (review.version !== version) {
            throw new ApplicationError("CONFLICT", "Your people changed while you were reviewing.");
          }
          peopleCount = review.readyEmployees.length;
          if (onlyIf === "WITHOUT_READY_PEOPLE" && peopleCount > 0) {
            throw new ApplicationError("CONFLICT", "Your import has people to review.");
          }
          return true;
        });
        logger.info(
          { userId: ctx.user?.userId, approved, peopleCount },
          "Import approval finished",
        );
      } catch (error) {
        logger.warn(
          {
            userId: ctx.user?.userId,
            code: error instanceof ApplicationError ? error.code : "UNEXPECTED",
          },
          "Import approval failed",
        );
        throw error;
      }
    },
    addApprovedPeople: (ctx, tx, finish) =>
      addApprovedPeople({ invites, setupParts }, ctx, tx, finish),
    reportAddedPeople({ selected, ownerEmployeeId, invitedEmployeeIds, ...counts }) {
      logger.info(counts, "Added the approved people");
      for (const employee of selected) {
        logger.info(employee, "Selected an import employee");
      }
      // With no import employees, the only employee added is the setup owner's.
      if (selected.length === 0 && ownerEmployeeId) {
        logger.info({ employeeId: ownerEmployeeId }, "Added the setup owner as an employee");
      } else if (ownerEmployeeId) {
        logger.info({ employeeId: ownerEmployeeId }, "Linked the owner to their employee");
      }
      if (invitedEmployeeIds.length > 0) {
        logger.info({ employeeIds: invitedEmployeeIds }, "Invites created at setup");
      }
    },
    async reopenReview(ctx) {
      requireImportAccess(ctx);
      const reopened = await transact(async (tx) => {
        if (!(await setupSteps.reopenImportStep(ctx, tx))) {
          return false;
        }
        if (await employeeSetup.hasDemoEmployees(ctx, tx)) {
          await deleteAllEmployees(ctx, tx);
        }
        return true;
      });
      if (reopened) {
        logger.info("Reopened the review");
      }
    },
  };
}

/**
 * Adds the approved people in `tx`, linking the owner, applying modules' choices and returning
 * the invites they chose to send.
 */
async function addApprovedPeople(
  { invites, setupParts }: { invites: SetupInvites; setupParts: readonly SetupPart[] },
  ctx: SecurityContext,
  tx: Tx,
  finish: SetupFinish,
): Promise<SetupInvite[]> {
  requireImportAccess(ctx);
  // Before any lock or read: a choice a module does not take is refused outright.
  const applyChoices = prepareModuleChoices(setupParts, finish.moduleChoices);
  await lockImport(tx);
  const review = await readImportReview(ctx, tx);
  const { readyEmployees, managers } = review;
  if (readyEmployees.length === 0) {
    return addOwnerAsEmployee(invites, ctx, tx, finish, applyChoices);
  }
  // Locations already have their terms when the new people join them.
  for (const apply of applyChoices) await apply(ctx, tx);
  const { idsByEmail, ...counts } = await createApprovedEmployees(ctx, tx, review, finish);
  const idOf = (employee: { values: { email: { value: string | null } } }) =>
    idsByEmail.get(employee.values.email.value?.toLowerCase() ?? "");
  const owner = readyEmployees.find(({ key }) => key === finish.ownerEmployeeKey);
  const invitees = setupInvitees(
    readyEmployees,
    managers,
    finish.inviteAudience,
    finish.ownerEmployeeKey,
    finish.ownerEmail,
  );
  const sent = await sendInvites(
    invites,
    ctx,
    tx,
    finish,
    invitees.flatMap((employee) => idOf(employee) ?? []),
  );
  tx.publish("imports.people_added", {
    ...counts,
    selected: readyEmployees.map(({ records, photoFileId }) => ({
      recordIds: records.map(({ id }) => id),
      photoFileId,
    })),
    ownerEmployeeId: (owner && idOf(owner)) ?? null,
    invitedEmployeeIds: sent.map(({ employeeId }) => employeeId),
  });
  return sent;
}

/**
 * Adds the setup owner as the company's only employee when the approved import has no ready
 * people, on the default terms, named from what they gave, their user's name or their email,
 * and linked to the owner's user; applying the modules' choices after them puts them in the
 * choices' terms, such as their allowance.
 */
async function addOwnerAsEmployee(
  invites: SetupInvites,
  ctx: SecurityContext,
  tx: Tx,
  finish: SetupFinish,
  applyChoices: readonly ((ctx: SecurityContext, tx: Tx) => Promise<void>)[],
): Promise<SetupInvite[]> {
  const ownerUser = (await owners.readOwner(tx))!;
  const owner = parseOwner(finish, ownerUser.name);
  const { idsByEmail, ...counts } = await employeeSetup.createImportedEmployees(
    ctx,
    tx,
    [{ ...owner, userId: finish.ownerUserId }],
    { kind: "ADDED_AS_OWNER_AT_SETUP" },
  );
  const ownerEmployeeId = idsByEmail.get(owner.email) ?? null;
  // An owner who signed up without a name gets the employee's.
  if (!ownerUser.name.trim()) {
    await owners.setUserName(ctx, tx, finish.ownerUserId, `${owner.firstName} ${owner.lastName}`);
  }
  for (const apply of applyChoices) await apply(ctx, tx);
  const sent = await sendInvites(invites, ctx, tx, finish, []);
  tx.publish("imports.people_added", {
    ...counts,
    selected: [],
    ownerEmployeeId,
    invitedEmployeeIds: sent.map(({ employeeId }) => employeeId),
  });
  return sent;
}

/** The owner's employee, named from what they gave, their user's name or their email. */
function parseOwner(finish: SetupFinish, userName: string) {
  return parseNewEmployee({
    ...ownerNameFrom({ given: finish.ownerName, userName, email: finish.ownerEmail }),
    email: finish.ownerEmail,
  });
}

/** Sends the setup invites to these employees as setup answers them, and for no one returns none. */
async function sendInvites(
  invites: SetupInvites,
  ctx: SecurityContext,
  tx: Tx,
  finish: SetupFinish,
  employeeIds: string[],
): Promise<SetupInvite[]> {
  const sent = await invites.sendAtSetup(
    ctx,
    tx,
    { employeeIds, note: finish.inviteNote, invitedByUserId: finish.ownerUserId },
    finish.linkOrigin,
  );
  return sent.map(({ employee, expiresAt, link }) => ({
    employeeId: employee.id,
    name: `${employee.firstName} ${employee.lastName}`,
    expiresAt,
    link,
  }));
}

/**
 * Turns the ready import employees into employees, with the photo, manager and location review
 * shows; the owner's user is linked to the one they said they are.
 */
function createApprovedEmployees(
  ctx: SecurityContext,
  tx: Tx,
  { readyEmployees, managers }: Pick<ImportReview, "readyEmployees" | "managers">,
  finish: SetupFinish,
) {
  return employeeSetup.createImportedEmployees(
    ctx,
    tx,
    readyEmployees.map((employee) => ({
      ...toNewEmployeeInput(employee),
      avatarFileId: employee.photoFileId ?? undefined,
      managerEmail: managers.get(employee.key)?.manager?.values.email.value,
      locationName: employee.values.location.value,
      userId: employee.key === finish.ownerEmployeeKey ? finish.ownerUserId : undefined,
    })),
    { kind: "ADDED_FROM_IMPORT" },
  );
}

/**
 * Each module's choice, checked, as it applies in setup's transaction; a choice for a module the
 * build does not run is invalid input. A skipped choice (null) applies nothing.
 */
function prepareModuleChoices(
  parts: readonly SetupPart[],
  choices: Readonly<Record<string, unknown>>,
): ((ctx: SecurityContext, tx: Tx) => Promise<void>)[] {
  return Object.entries(choices).flatMap(([key, choice]) => {
    if (choice === null || choice === undefined) return [];
    const part = parts.find((candidate) => candidate.key === key);
    if (!part) throw invalidInput([{ field: key, code: "not_offered" }]);
    return [part.prepare(choice)];
  });
}
