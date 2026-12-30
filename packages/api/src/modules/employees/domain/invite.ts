import { createHash, randomBytes } from "node:crypto";
import { invalidInput } from "@getbroccoli/sdk";
import type { PermissionProfile } from "@getbroccoli/sdk/security";

import {
  type GiveableProfiles,
  isCustomProfileKey,
  parseGiveableProfiles,
} from "../../../core/security";
import { parseEmployeeIds } from "./employee";

/** How long an invite link works. */
export const INVITE_DAYS = 7;

/** The longest note an invite carries. */
export const NOTE_MAX_LENGTH = 1_000;

/** Whether a note holds a link, which Broccoli's relay refuses outside the instance's origin. */
export function noteHasLink(note: string): boolean {
  return /https?:\/\/|www\./i.test(note);
}

/** How the person gets their invite: by email, or as a link the admin copies and sends. */
export type InviteDelivery = "sent_by_email" | "copied_by_owner";

/** Whether a person can sign in: no open invite, an invite not accepted yet, or a linked user. */
export type SignInState = "not_invited" | "pending" | "joined";

/** A person's sign-in state, and what an admin needs to know about their invite. */
export interface SignInStatus {
  state: SignInState;
  /** The linked user is the owner, or an unlinked, non-demo employee has the owner's email. */
  isWorkspaceOwner: boolean;
  /** When the pending invite stops working; null without one. */
  expiresAt: Date | null;
  /** Whether sending the pending invite's email failed. */
  notSent: boolean;
  /** Whether the person's email already belongs to an account, so they cannot be invited. */
  emailHasAccount: boolean;
  /** Whether an invite can be sent: not joined, not demo data, and no account has their email. */
  canBeInvited: boolean;
}

/** An admin's offer to one person to sign in, by a single-use link. */
export interface Invite {
  id: string;
  employeeId: string;
  /** The employee's email when invited, lowercased; the user is created with it. */
  email: string;
  /** The SHA-256 of the token in the link; the token itself is never stored. */
  tokenHash: string;
  /** The profiles the person gets beside `EMPLOYEE`. */
  profiles: PermissionProfile[];
  note: string | null;
  /** Null once the inviter's user is deleted. */
  invitedByUserId: string | null;
  createdAt: Date;
  expiresAt: Date;
  sendFailedAt: Date | null;
  acceptedAt: Date | null;
  cancelledAt: Date | null;
  replacedAt: Date | null;
}

/** The secret in an invite link, 256 random bits, and the hash stored for it. */
export function createInviteToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashInviteToken(token) };
}

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** The link that opens the invite page; the token is in the fragment, so no server or `Referer` sees it. */
export function inviteLink(origin: string, token: string): string {
  return `${origin}/invite#${token}`;
}

/** When an invite made at `now` stops working. */
export function inviteExpiry(now: Date): Date {
  return new Date(now.getTime() + INVITE_DAYS * 24 * 60 * 60 * 1000);
}

/** Whether a person can get an invite: not joined, not demo data, and no account has their email. */
export function canBeInvited({
  employee,
  isDemo,
  emailHasAccount,
}: {
  employee: { userId: string | null };
  isDemo: boolean;
  emailHasAccount: boolean;
}): boolean {
  return !employee.userId && !isDemo && !emailHasAccount;
}

/** Not accepted, cancelled or replaced; an expired invite stays open. */
export function isOpen(invite: Invite): boolean {
  return !invite.acceptedAt && !invite.cancelledAt && !invite.replacedAt;
}

/** Whether the invite went to this address, which is the one the person would sign in with. */
export function inviteReaches(invite: { email: string } | undefined, email: string): boolean {
  return invite !== undefined && email.toLowerCase() === invite.email;
}

/**
 * Whether the person can join with this open invite at `now`: it has not expired, they can still
 * be invited, and their email is still the one it was sent to, which their account gets.
 */
export function canAccept(
  invite: Invite,
  invitee: {
    employee: { userId: string | null; email: string };
    isDemo: boolean;
    emailHasAccount: boolean;
  },
  now = new Date(),
): boolean {
  return (
    !isExpired(invite, now) &&
    canBeInvited(invitee) &&
    inviteReaches(invite, invitee.employee.email)
  );
}

/** Whether the invite's link had stopped working with time at `now`. */
export function isExpired(invite: Invite, now: Date): boolean {
  return invite.expiresAt <= now;
}

/**
 * The profiles joining with this invite gives: a custom profile deleted or deactivated since it
 * was sent is dropped, while an off module's stays beside the ones that still exist.
 */
export function profilesOnJoining(
  invite: Pick<Invite, "profiles">,
  activeProfiles: ReadonlySet<string>,
): PermissionProfile[] {
  return invite.profiles.filter(
    (profile) => !isCustomProfileKey(profile) || activeProfiles.has(profile),
  );
}

/** A person's sign-in state from whether they joined and their open invite. */
export function signInStatus(
  invitee: {
    employee: { userId: string | null; email: string };
    isDemo: boolean;
    emailHasAccount: boolean;
  },
  open: Invite | undefined,
  owner: { userId: string; email: string } | null,
): SignInStatus {
  const { emailHasAccount } = invitee;
  const isWorkspaceOwner =
    !!owner &&
    (invitee.employee.userId
      ? invitee.employee.userId === owner.userId
      : !invitee.isDemo && invitee.employee.email.toLowerCase() === owner.email);
  const known = { emailHasAccount, isWorkspaceOwner, canBeInvited: canBeInvited(invitee) };
  if (invitee.employee.userId) {
    return { state: "joined", expiresAt: null, notSent: false, ...known };
  }
  return open
    ? { state: "pending", expiresAt: open.expiresAt, notSent: !!open.sendFailedAt, ...known }
    : { state: "not_invited", expiresAt: null, notSent: false, ...known };
}

/**
 * The input of a send as the service uses it: canonical ids, each once, the profiles to give, each
 * one an admin may give, and the note.
 */
export function parseInviteInput(
  {
    employeeIds,
    profiles,
    note,
  }: {
    employeeIds: readonly string[];
    profiles?: readonly PermissionProfile[] | null;
    note?: string | null;
  },
  giveable: GiveableProfiles,
) {
  const ids = parseEmployeeIds(employeeIds);
  return {
    employeeIds: ids,
    profiles: profiles ? parseGiveableProfiles(profiles, giveable) : null,
    note: parseInviteNote(note),
  };
}

/** An invite's note as stored: trimmed, null when blank; refuses one over `NOTE_MAX_LENGTH`. */
export function parseInviteNote(note: string | null | undefined): string | null {
  const trimmed = note?.trim() || null;
  if (trimmed && trimmed.length > NOTE_MAX_LENGTH) {
    throw invalidInput([{ field: "note", code: "too_long" }]);
  }
  return trimmed;
}
