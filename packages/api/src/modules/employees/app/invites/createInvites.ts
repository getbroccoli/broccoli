import { invalidInput } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { JobQueue } from "@getbroccoli/sdk/jobs";
import type { SecretBox } from "@getbroccoli/sdk/module";
import type { PermissionProfile, SecurityContext } from "@getbroccoli/sdk/security";
import { employeeNotFound } from "@getbroccoli/sdk/employees";

import { createRecordHistoryService } from "../../../../core/records";
import type { GiveableProfiles } from "../../../../core/security";
import { employeeRepository, inviteRepository } from "../../db";
import {
  canBeInvited,
  createInviteToken,
  type InviteDelivery,
  inviteExpiry,
  inviteLink,
  inviteReaches,
  noteHasLink,
  permissionProfilesText,
} from "../../domain";
import type { SentInvite } from "./employeeInviteService";

const recordHistory = createRecordHistoryService();

/**
 * How invites go now: by email while mail is chosen and `requested` asks for nothing else, else
 * as links. Refuses a note with a link when Broccoli's relay would carry it.
 */
export async function chooseDelivery(
  readMailer: () => Promise<{ sendsThroughBroccoli: boolean } | null>,
  requested: InviteDelivery | null | undefined,
  note: string | null,
): Promise<InviteDelivery> {
  const mailer = requested === "copied_by_owner" ? null : await readMailer();
  if (mailer?.sendsThroughBroccoli && note && noteHasLink(note)) {
    throw invalidInput([{ field: "note", code: "has_link" }]);
  }
  return mailer ? "sent_by_email" : "copied_by_owner";
}

/** Who to invite, and how. */
interface NewInvites {
  employeeIds: string[];
  /** None keeps an open invite's, unless its email has changed since. */
  profiles: PermissionProfile[] | null;
  /** The loaded profiles, whose keys a new invite keeps from an open one while they are off. */
  giveable: GiveableProfiles;
  note: string | null;
  invitedByUserId: string | null;
  delivery: InviteDelivery;
  linkOrigin: string;
}

/**
 * Makes one invite for each of these people who can be invited, replacing any open one, joining
 * `tx`; queues its email or returns its link. Refuses with NOT_FOUND for an id of nobody.
 */
export async function createInvites(
  ctx: SecurityContext,
  tx: Tx,
  { jobs, secretBox }: { jobs: JobQueue; secretBox: SecretBox },
  { employeeIds, profiles, giveable, note, invitedByUserId, delivery, linkOrigin }: NewInvites,
): Promise<SentInvite[]> {
  const now = new Date();
  const { invited, openOf, employeesById } = await readInvitees(tx, employeeIds);
  const made: SentInvite[] = [];
  for (const employee of invited) {
    const replaced = openOf.get(employee.id);
    const inviteProfiles = profilesForSend({
      asked: profiles,
      replaced,
      currentEmail: employee.email,
      giveable,
    });
    const { invite, token } = await replaceInvite(tx, {
      employeeId: employee.id,
      email: employee.email,
      profiles: inviteProfiles,
      note,
      invitedByUserId,
      now,
    });
    const historyLine = await appendSignInLine(ctx, tx, employee.id, {
      kind: "INVITE_SENT",
      ref: invite.id,
      from: replaced ? "INVITED" : "NOT_INVITED",
      to: "INVITED",
      profilesChange: profilesChangeOf(replaced?.profiles ?? [], inviteProfiles, giveable),
    });
    if (delivery === "sent_by_email") {
      await jobs.send(tx, "employees.sendInvite", {
        inviteId: invite.id,
        encryptedToken: secretBox.encrypt(token),
      });
    }
    made.push({
      employee: employeesById.get(employee.id)!,
      expiresAt: invite.expiresAt,
      delivery,
      link: delivery === "copied_by_owner" ? inviteLink(linkOrigin, token) : null,
      historyLine,
    });
  }
  return made;
}

/** Writes the line that changes the person's `signIn` field, and its profiles when an invite send changed them. */
export async function appendSignInLine(
  ctx: SecurityContext,
  tx: Tx,
  employeeId: string,
  {
    kind,
    ref,
    from,
    to,
    profilesChange,
  }: {
    kind: "INVITE_SENT" | "INVITE_CANCELLED" | "INVITE_ACCEPTED";
    ref: string;
    from: string;
    to: string;
    profilesChange?: { oldValue: string; newValue: string } | null;
  },
) {
  const [line] = await recordHistory.append(ctx, tx, {
    recordType: "employee",
    operation: "UPDATED",
    cause: { kind, ref },
    records: [
      {
        recordId: employeeId,
        changes: [
          { field: "signIn", oldValue: from, newValue: to },
          ...(profilesChange ? [{ field: "permissionProfiles", ...profilesChange }] : []),
        ],
      },
    ],
  });
  return line!;
}

/**
 * Creates the person's invite, replacing any open one, and its token. One `now` for every invite
 * of a send keeps their expiry together.
 */
async function replaceInvite(
  tx: Tx,
  {
    employeeId,
    email,
    profiles,
    note,
    invitedByUserId,
    now,
  }: {
    employeeId: string;
    email: string;
    profiles: PermissionProfile[];
    note: string | null;
    invitedByUserId: string | null;
    now: Date;
  },
) {
  const { token, tokenHash } = createInviteToken();
  const invite = await inviteRepository(tx).replace(
    {
      employeeId,
      email: email.toLowerCase(),
      tokenHash,
      profiles,
      note,
      invitedByUserId,
      expiresAt: inviteExpiry(now),
    },
    now,
  );
  return { invite, token };
}

/**
 * The profiles a new invite carries: the ones asked for beside those an open invite to the same
 * email gave from an off module, or the open invite's own while its email still matches the person's.
 */
function profilesForSend({
  asked,
  replaced,
  currentEmail,
  giveable,
}: {
  asked: PermissionProfile[] | null;
  replaced: { email: string; profiles: PermissionProfile[] } | undefined;
  currentEmail: string;
  giveable: GiveableProfiles;
}): PermissionProfile[] {
  const replacedProfiles = inviteReaches(replaced, currentEmail) ? (replaced?.profiles ?? []) : [];
  if (asked) {
    // A profile nobody may give now stays on the invite, as an off module's does.
    return [...asked, ...replacedProfiles.filter((profile) => !giveable.assignable.has(profile))];
  }
  return replacedProfiles;
}

/** How the profiles an invite gives differ from the open invite's, or null when they do not. */
function profilesChangeOf(
  before: readonly PermissionProfile[],
  after: readonly PermissionProfile[],
  { definitions }: GiveableProfiles,
) {
  const oldValue = permissionProfilesText(before, definitions);
  const newValue = permissionProfilesText(after, definitions);
  return oldValue === newValue ? null : { oldValue, newValue };
}

/**
 * Locks the people, as sends, cancels and accepts of one person take turns, and reads those who
 * can be invited, whole for the answer, with their open invites. Refuses an id of nobody.
 */
async function readInvitees(tx: Tx, employeeIds: string[]) {
  await employeeRepository(tx).lockByIds(employeeIds);
  const [invitees, open] = await Promise.all([
    inviteRepository(tx).findInvitees(employeeIds),
    inviteRepository(tx).findOpen(employeeIds),
  ]);
  if (invitees.length < employeeIds.length) {
    throw employeeNotFound();
  }
  const invited = invitees.filter(canBeInvited).map(({ employee }) => employee);
  const employeesById = new Map(
    (await employeeRepository(tx).findByIds(invited.map(({ id }) => id))).map((employee) => [
      employee.id,
      employee,
    ]),
  );
  return {
    invited,
    openOf: new Map(open.map((invite) => [invite.employeeId, invite])),
    employeesById,
  };
}
