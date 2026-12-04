import { invalidInput } from "@broccoli/sdk";
import type { Tx } from "@broccoli/sdk/db";
import type { JobQueue } from "@broccoli/sdk/jobs";
import type { SecretBox } from "@broccoli/sdk/module";
import type { PermissionProfile, SecurityContext } from "@broccoli/sdk/security";
import { employeeNotFound } from "@broccoli/sdk/employees";

import { createRecordHistoryService } from "../../../../core/records";
import { employeeRepository, inviteRepository } from "../../db";
import {
  canBeInvited,
  createInviteToken,
  type InviteDelivery,
  inviteExpiry,
  inviteLink,
  noteHasLink,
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
  /** None keeps an open invite's. */
  profiles: PermissionProfile[] | null;
  /** The loaded profiles' keys; a new invite keeps the others an open one gives, such as an off module's. */
  loaded: readonly PermissionProfile[];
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
  { employeeIds, profiles, loaded, note, invitedByUserId, delivery, linkOrigin }: NewInvites,
): Promise<SentInvite[]> {
  const now = new Date();
  const { invited, openOf, employeesById } = await readInvitees(tx, employeeIds);
  const made: SentInvite[] = [];
  for (const employee of invited) {
    const replaced = openOf.get(employee.id);
    const { token, tokenHash } = createInviteToken();
    const invite = await inviteRepository(tx).replace(
      {
        employeeId: employee.id,
        email: employee.email.toLowerCase(),
        tokenHash,
        // A new link without profiles keeps the ones its invite had.
        profiles: profiles
          ? [...profiles, ...(replaced?.profiles ?? []).filter((kept) => !loaded.includes(kept))]
          : (replaced?.profiles ?? []),
        note,
        invitedByUserId,
        expiresAt: inviteExpiry(now),
      },
      now,
    );
    const historyLine = await appendSignInLine(ctx, tx, employee.id, {
      kind: "INVITE_SENT",
      ref: invite.id,
      from: replaced ? "INVITED" : "NOT_INVITED",
      to: "INVITED",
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

/** Writes the line that changes the person's `signIn` field. */
export async function appendSignInLine(
  ctx: SecurityContext,
  tx: Tx,
  employeeId: string,
  {
    kind,
    ref,
    from,
    to,
  }: {
    kind: "INVITE_SENT" | "INVITE_CANCELLED" | "INVITE_ACCEPTED";
    ref: string;
    from: string;
    to: string;
  },
) {
  const [line] = await recordHistory.append(ctx, tx, {
    recordType: "employee",
    operation: "UPDATED",
    cause: { kind, ref },
    records: [
      { recordId: employeeId, changes: [{ field: "signIn", oldValue: from, newValue: to }] },
    ],
  });
  return line!;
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
