import { ApplicationError } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import { parseUuid } from "@getbroccoli/sdk";
import type { Orm, Transact, Tx } from "@getbroccoli/sdk/db";
import type { JobHandlers, JobQueue } from "@getbroccoli/sdk/jobs";
import type { SecretBox } from "@getbroccoli/sdk/module";
import { type Employee, employeeNotFound } from "@getbroccoli/sdk/employees";

import {
  createInstanceService,
  createOwnerService,
  type MailSettingsService,
} from "../../../../core/instance";
import {
  type PermissionProfile,
  PrincipalSecurityContext,
  type ProfileDefinitions,
  profilesOf,
  type SecurityContext,
} from "@getbroccoli/sdk/security";
import type { HistoryLine } from "@getbroccoli/sdk/records";
import {
  isCustomProfileKey,
  permissionProfileRepository,
  readGiveableProfiles,
  readProfileDefinitions,
} from "../../../../core/security";
import { employeeRepository, inviteRepository } from "../../db";
import {
  canAccept,
  signInStatus,
  hashInviteToken,
  type InviteDelivery,
  parseInviteInput,
  parseInviteNote,
  type SignInStatus,
} from "../../domain";
import { employeeDirectory } from "../employeeDirectory";
import { appendSignInLine, chooseDelivery, createInvites } from "./createInvites";
import { sendInviteJob } from "./sendInviteJob";

const instances = createInstanceService();
const owners = createOwnerService();

/** An admin's invites to sign in, from sending them to the person joining. */
export interface EmployeeInviteService {
  /**
   * Invites people: one new invite each, replacing any open one, by email while mail is chosen
   * and `delivery` asks for nothing else, else as links in the answer. Skips people who joined,
   * whose email has an account, or who are demo data.
   */
  send: (ctx: SecurityContext, input: InviteInput, linkOrigin: string) => Promise<SentInvite[]>;
  /**
   * Invites people as setup finishes, joining its `tx`: as `send` does, with no profile beside
   * `EMPLOYEE`, without the cap on how many, and nothing for no one.
   */
  sendAtSetup: (
    ctx: SecurityContext,
    tx: Tx,
    input: { employeeIds: string[]; note: string | null; invitedByUserId: string },
    linkOrigin: string,
  ) => Promise<SentInvite[]>;
  /** Cancels the person's open invite; refuses with NOT_FOUND without one. */
  cancel: (
    ctx: SecurityContext,
    input: { employeeId: string },
  ) => Promise<{ employee: Employee; historyLine: HistoryLine }>;
  /** Each person's sign-in state, by employee id; unknown ids are left out. */
  readStatuses: (
    ctx: SecurityContext,
    employeeIds: readonly string[],
  ) => Promise<Map<string, SignInStatus>>;
  /** How invites reach people now. */
  delivery: (ctx: SecurityContext) => Promise<InviteDelivery>;
  /** Where invite links open now: the mail choice's saved address, or `currentOrigin` without mail. */
  linkOrigin: (ctx: SecurityContext, currentOrigin: string) => Promise<string>;
  /** What the invite page shows for a token; null for one that does not open an invite. */
  lookUp: (token: string) => Promise<InviteDetails | null>;
  /**
   * Joins the person behind the token in `tx`, which Better Auth's writes join: `createUser` makes
   * their user, then they get the invite's profiles and their employee. A custom profile deleted
   * since the invite was sent gives nothing; the rest stay. Null for a token that does not open an
   * invite, such as one used a moment ago.
   */
  accept: <Joined extends { user: { id: string } }>(
    tx: Tx,
    token: string,
    createUser: (account: { email: string; name: string }) => Promise<Joined>,
  ) => Promise<{
    joined: Joined;
    inviteId: string;
    employeeId: string;
    /** The profiles the new user was given, which the invite asked for and still exist. */
    profiles: PermissionProfile[];
  } | null>;
  jobs: JobHandlers;
}

export interface InviteInput {
  employeeIds: readonly string[];
  /** Beside `EMPLOYEE`, which everyone has; `OWNER` is refused. None keeps an open invite's. */
  profiles?: readonly PermissionProfile[] | null;
  note?: string | null;
  /** `copied_by_owner` asks for links even while mail is chosen. */
  delivery?: InviteDelivery | null;
}

export interface SentInvite {
  employee: Employee;
  expiresAt: Date;
  delivery: InviteDelivery;
  /** The link to copy and send; only for `copied_by_owner`, and only here. */
  link: string | null;
  /** The line the invite added to the person's history. */
  historyLine: HistoryLine;
}

export interface InviteDetails {
  companyName: string;
  inviterFirstName: string | null;
  firstName: string;
  email: string;
  expiresAt: Date;
}

export function createEmployeeInviteService({
  orm,
  transact,
  logger,
  jobs,
  secretBox,
  mailSettings,
  readCompany,
  profiles,
}: {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  jobs: JobQueue;
  secretBox: SecretBox;
  mailSettings: MailSettingsService;
  /** The company, whose name the invite and its page show. */
  readCompany: (ctx: SecurityContext) => Promise<{ name: string | null }>;
  /** The build's permission profiles, which the new user's rights come from. */
  profiles: ProfileDefinitions;
}): EmployeeInviteService {
  // The job and the public invite page run without a user.
  const system = PrincipalSecurityContext.system();
  const invites = inviteRepository(orm);
  const readMailer = (tx?: Tx) => mailSettings.readMailer(system, tx);
  const readCompanyName = async () => (await readCompany(system)).name ?? "";
  const newInvite = { jobs, secretBox };

  return {
    send: async (ctx, input, linkOrigin) => {
      ctx.requireOwnIdentity();
      ctx.require("MANAGE_WORKSPACE");
      // Giving profiles is giving permissions, which managing the workspace alone does not imply.
      if (input.profiles) {
        ctx.require("MANAGE_PERMISSIONS");
      }
      const giveable = await readGiveableProfiles(orm, profiles);
      const { employeeIds, profiles: given, note } = parseInviteInput(input, giveable);
      // A demo's owner is provisional; an account they invited would outlive the demo.
      if ((await instances.readInstance(orm)).demoExpiresAt) {
        throw new ApplicationError("CONFLICT", "Invites start once the demo ends.");
      }
      const delivery = await chooseDelivery(readMailer, input.delivery, note);
      const sent = await transact((tx) =>
        createInvites(ctx, tx, newInvite, {
          employeeIds,
          profiles: given,
          giveable,
          note,
          invitedByUserId: ctx.user?.userId ?? null,
          delivery,
          linkOrigin,
        }),
      );
      logger.info(
        {
          employeeIds: sent.map(({ employee }) => employee.id),
          delivery,
          permissionProfiles: given,
          profilesChanged: sent.filter(({ historyLine }) =>
            historyLine.changes.some(({ field }) => field === "permissionProfiles"),
          ).length,
        },
        "Invites created",
      );
      return sent;
    },

    sendAtSetup: async (ctx, tx, { employeeIds, note, invitedByUserId }, linkOrigin) => {
      ctx.requireOwnIdentity();
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      const trimmedNote = parseInviteNote(note);
      if (employeeIds.length === 0) {
        return [];
      }
      const giveable = await readGiveableProfiles(tx, profiles);
      return createInvites(ctx, tx, newInvite, {
        employeeIds,
        profiles: [],
        giveable,
        note: trimmedNote,
        invitedByUserId,
        // In `tx`: setup holds its locks here, so another connection could wait on them.
        delivery: await chooseDelivery(() => readMailer(tx), null, trimmedNote),
        linkOrigin,
      });
    },

    cancel: async (ctx, { employeeId: id }) => {
      ctx.requireOwnIdentity();
      ctx.require("MANAGE_WORKSPACE");
      const employeeId = parseUuid(id);
      if (!employeeId) {
        throw employeeNotFound();
      }
      const { employee, historyLine, inviteId } = await transact(async (tx) => {
        await employeeRepository(tx).lockByIds([employeeId]);
        const cancelled = await inviteRepository(tx).cancelOpen(employeeId, new Date());
        const employee = cancelled && (await employeeRepository(tx).findById(employeeId));
        if (!cancelled || !employee) {
          throw new ApplicationError("NOT_FOUND", "The person has no open invite.");
        }
        const historyLine = await appendSignInLine(ctx, tx, employeeId, {
          kind: "INVITE_CANCELLED",
          ref: cancelled.id,
          from: "INVITED",
          to: "NOT_INVITED",
        });
        return { employee, historyLine, inviteId: cancelled.id };
      });
      logger.info({ inviteId, employeeId }, "Invite cancelled");
      return { employee, historyLine };
    },

    readStatuses: async (ctx, ids) => {
      ctx.require("MANAGE_WORKSPACE");
      const employeeIds = ids.flatMap((id) => parseUuid(id) ?? []);
      const [invitees, open, owner] = await Promise.all([
        invites.findInvitees(employeeIds),
        invites.findOpen(employeeIds),
        owners.readOwner(orm),
      ]);
      const openOf = new Map(open.map((invite) => [invite.employeeId, invite]));
      return new Map(
        invitees.map((invitee) => [
          invitee.employee.id,
          signInStatus(invitee, openOf.get(invitee.employee.id), owner),
        ]),
      );
    },

    delivery: async (ctx) => {
      // The setup holder previews setup's invites before the owner exists.
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      return (await readMailer()) ? "sent_by_email" : "copied_by_owner";
    },

    linkOrigin: async (ctx, currentOrigin) => {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      return (await readMailer())?.linkOrigin ?? currentOrigin;
    },

    lookUp: async (token) => {
      const invite = await invites.findOpenByTokenHash(hashInviteToken(token));
      if (!invite) {
        return null;
      }
      const [[invitee], inviter, companyName] = await Promise.all([
        invites.findInvitees([invite.employeeId]),
        invite.invitedByUserId ? invites.findInviter(invite.invitedByUserId) : null,
        readCompanyName(),
      ]);
      if (!invitee || !canAccept(invite, invitee)) {
        return null;
      }
      return {
        companyName,
        inviterFirstName: inviter?.name?.split(" ")[0] ?? null,
        firstName: invitee.employee.firstName,
        email: invite.email,
        expiresAt: invite.expiresAt,
      };
    },

    accept: async (tx, token, createUser) => {
      const tokenHash = hashInviteToken(token);
      const found = await inviteRepository(tx).findOpenByTokenHash(tokenHash);
      if (!found) {
        return null;
      }
      // In the order a send takes them, the person first, so the two cannot deadlock.
      await employeeRepository(tx).lockByIds([found.employeeId]);
      const invite = await inviteRepository(tx).lockOpenByTokenHash(tokenHash);
      const [invitee] = await inviteRepository(tx).findInvitees([found.employeeId]);
      if (!invite || !invitee || !canAccept(invite, invitee)) {
        return null;
      }
      const { employee } = invitee;
      const joined = await createUser({
        email: invite.email,
        name: `${employee.firstName} ${employee.lastName}`,
      });
      const userId = joined.user.id;
      const definitions = await readProfileDefinitions(tx, profiles);
      // An invite is prospective: a custom profile deleted since it was sent is dropped, while an
      // off module's stays stored beside the ones that still exist.
      const invited = invite.profiles.filter(
        (profile) => !isCustomProfileKey(profile) || Object.hasOwn(definitions, profile),
      );
      const { missing } = await permissionProfileRepository(tx).replaceProfiles(
        userId,
        invited,
        Object.keys(definitions),
      );
      const persisted = invited.filter((profile) => !missing.includes(profile));
      await employeeRepository(tx).linkUser(employee.id, userId);
      await inviteRepository(tx).markAccepted(invite.id, new Date());
      // The new user writes their own line.
      const newUser = PrincipalSecurityContext.user(
        {
          userId,
          email: invite.email,
          isOwner: false,
          permissionProfiles: profilesOf(persisted, false, definitions),
          employeeId: employee.id,
        },
        employeeDirectory(orm),
        { profiles: definitions },
      );
      await appendSignInLine(newUser, tx, employee.id, {
        kind: "INVITE_ACCEPTED",
        ref: invite.id,
        from: "INVITED",
        to: "JOINED",
      });
      return { joined, inviteId: invite.id, employeeId: employee.id, profiles: persisted };
    },

    jobs: sendInviteJob({ orm, logger, secretBox, readMailer, readCompanyName }),
  };
}
