import type { Orm } from "@getbroccoli/sdk/db";
import { type ProfileDefinitions, type SecurityContext } from "@getbroccoli/sdk/security";
import { mutationPayload } from "@getbroccoli/sdk/graphql";

import { readUserHasPassword } from "../../../core/auth";
import { perRequest } from "../../../core/graphql";
import type { Mode } from "../../../core/env";
import type { Resolvers, ResolversTypes } from "../../../core/graphql";
import {
  createSetupSessionService,
  createInstanceService,
  type AiConfig,
  type AiSettingsService,
  type DrivingDistanceService,
  type MailConfig,
  type MailSettingsService,
} from "../../../core/instance";
import type { SystemService } from "../app";

const setupSessions = createSetupSessionService();
const instances = createInstanceService();

const STEPS = {
  company: "COMPANY",
  import: "IMPORT",
  owner: "OWNER",
  ready: "READY",
  done: "DONE",
} as const;
const HOLDERS = { you: "YOU", another_device: "ANOTHER_DEVICE", nobody: "NOBODY" } as const;
const MODES = { self_hosted: "SELF_HOSTED", managed: "MANAGED", sandbox: "SANDBOX" } as const;
const AI_SOURCES = {
  broccoli_ai: "BROCCOLI_AI",
  openrouter: "OPENROUTER",
  external_agent: "EXTERNAL_AGENT",
} as const;
const OWNER_SIGN_IN_METHODS = {
  sign_in_with_google: "SIGN_IN_WITH_GOOGLE",
  sign_in_with_email: "SIGN_IN_WITH_EMAIL",
} as const;
const SETUP_INVITE_AUDIENCE_INPUTS = {
  ONLY_ADMINS: "only_admins",
  ADMINS_AND_MANAGERS: "admins_and_managers",
  EVERYONE: "everyone",
} as const;
const KEY_ORIGINS = { environment: "ENVIRONMENT", saved: "SAVED" } as const;
const MAIL_SOURCES = {
  broccoli_mail_relay: "BROCCOLI_MAIL_RELAY",
  smtp_server: "SMTP_SERVER",
  resend_api: "RESEND_API",
  no_email: "NO_EMAIL",
} as const;
const MAIL_SOURCE_INPUTS = {
  BROCCOLI_MAIL_RELAY: "broccoli_mail_relay",
  SMTP_SERVER: "smtp_server",
  RESEND_API: "resend_api",
  NO_EMAIL: "no_email",
} as const;
const AI_SOURCE_INPUTS = {
  BROCCOLI_AI: "broccoli_ai",
  OPENROUTER: "openrouter",
  EXTERNAL_AGENT: "external_agent",
} as const;

/**
 * The `Setup` object as core reads it. Modules add fields to the type and resolve them, so this
 * holds only what core itself returns.
 */
export interface SetupView {
  id: string;
  step: (typeof STEPS)[keyof typeof STEPS];
  mode: (typeof MODES)[keyof typeof MODES];
  holder: (typeof HOLDERS)[keyof typeof HOLDERS];
  demoExpiresAt: Date | null;
  ownerSignInMethod: (typeof OWNER_SIGN_IN_METHODS)[keyof typeof OWNER_SIGN_IN_METHODS] | null;
  passwordResetByEmail: boolean;
}

/** The signed-in user as `Query.me` reads it; modules add fields and `User` resolvers add the rest. */
export interface UserView {
  id: string;
  email: string;
  isOwner: boolean;
  permissionProfiles: string[];
  operations: string[];
}

/** The `Ai` object as core reads it; modules add fields and `Ai` resolvers add the rest. */
export interface AiView {
  id: string;
  /** Null on a managed instance, which chooses no source. */
  source: (typeof AI_SOURCES)[keyof typeof AI_SOURCES] | null;
  openRouterKey: (typeof KEY_ORIGINS)[keyof typeof KEY_ORIGINS] | null;
}

export function createResolvers(
  {
    orm,
    mode,
    sandbox,
    aiSettings,
    mailSettings,
    drivingDistances,
    profiles,
  }: {
    orm: Orm;
    mode: Mode;
    /** The sandbox this instance is, in sandbox mode; null otherwise. */
    sandbox: { name: string; release: string } | null;
    aiSettings: Pick<
      AiSettingsService,
      "read" | "save" | "readReceiptReading" | "suggestsReceiptReading" | "setReceiptReading"
    >;
    mailSettings: Pick<MailSettingsService, "read" | "save" | "sendTestEmail">;
    drivingDistances: Pick<
      DrivingDistanceService,
      "readGoogleMaps" | "saveGoogleMapsKey" | "removeGoogleMapsKey"
    >;
    /** The build's profiles; Owner's operations hold every core and module one. */
    profiles: ProfileDefinitions;
  },
  system: SystemService,
): Resolvers {
  const readSetup = (security: SecurityContext | null) => readSetupView(orm, mode, security);
  const passwordStatusByUser = perRequest(() => new Map<string, Promise<boolean>>());
  return {
    Query: {
      ping: () => "pong",
      setup: (_parent, _args, { security }) => readSetup(security),
      me: (_parent, _args, { security }) => {
        const user = security?.user;
        return user
          ? {
              id: user.userId,
              email: user.email,
              isOwner: user.isOwner,
              permissionProfiles: [...user.permissionProfiles],
              operations: profiles.OWNER.operations.filter((operation) => security.can(operation)),
            }
          : null;
      },
    },
    Ai: {
      receiptReading: async (_parent, _args, context) => {
        const reading = await aiSettings.readReceiptReading(context.getActor());
        return { allowed: reading.allowed, available: reading.available };
      },
      suggestsReceiptReading: (_parent, _args, context) =>
        aiSettings.suggestsReceiptReading(context.getActor()),
    },
    Setup: {
      sandbox: () => sandbox,
      ai: async (_parent, _args, context) =>
        toGraphql(await aiSettings.read(context.getActor()), mode),
      mail: async (_parent, _args, context) =>
        toMailGraphql(await mailSettings.read(context.getActor())),
      googleMaps: async (_parent, _args, context) => {
        const googleMaps = await drivingDistances.readGoogleMaps(context.getActor());
        return googleMaps && { id: "googleMaps", ...googleMaps };
      },
    },
    User: {
      hasPassword: (user, _args, context) => {
        const statuses = passwordStatusByUser(context);
        const saved = statuses.get(user.id);
        if (saved) return saved;
        const status = readUserHasPassword(orm, user.id);
        statuses.set(user.id, status);
        return status;
      },
    },
    Mutation: {
      system: () => ({}),
    },
    SystemMutations: {
      completeSetup: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["SetupCompletePayload"]>(async () => {
          const actor = context.getActor();
          const { ownerEmployeeKey, ownerName, inviteAudience, inviteNote, ...moduleChoices } =
            input ?? {};
          const invites = await system.completeSetup(actor, {
            ownerEmployeeKey: ownerEmployeeKey ?? null,
            ownerName: ownerName ?? null,
            inviteAudience: SETUP_INVITE_AUDIENCE_INPUTS[inviteAudience ?? "ONLY_ADMINS"],
            inviteNote: inviteNote ?? null,
            moduleChoices,
            linkOrigin: await context.publicOrigin(),
          });
          return { setup: await readSetup(actor), invites };
        }, ["CONFLICT", "INVALID_INPUT"]),
      resetSetup: (_parent, _args, context) =>
        mutationPayload<ResolversTypes["SetupResetPayload"]>(async () => {
          const actor = context.getActor();
          await system.resetSetup(actor);
          return { setup: await readSetup(actor) };
        }, ["CONFLICT"]),
      saveAiSource: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["SetupSaveAiSourcePayload"]>(async () => {
          const actor = context.getActor();
          await aiSettings.save(actor, {
            source: AI_SOURCE_INPUTS[input.source],
            openRouterKey: input.openRouterKey,
          });
          return { setup: await readSetup(actor) };
        }, ["INVALID_INPUT", "UNAVAILABLE", "CONFLICT"]),
      saveMailSettings: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["SetupSaveMailSettingsPayload"]>(async () => {
          const actor = context.getActor();
          await mailSettings.save(
            actor,
            { source: MAIL_SOURCE_INPUTS[input.source], from: input.from, secret: input.secret },
            await context.publicOrigin(),
          );
          return { setup: await readSetup(actor) };
        }, ["INVALID_INPUT", "UNAVAILABLE", "CONFLICT"]),
      sendTestEmail: (_parent, _args, context) =>
        mutationPayload<ResolversTypes["SetupSendTestEmailPayload"]>(async () => {
          const actor = context.getActor();
          await mailSettings.sendTestEmail(actor);
          return { setup: await readSetup(actor) };
        }, ["UNAVAILABLE", "CONFLICT"]),
      saveGoogleMapsKey: (_parent, { key }, context) =>
        mutationPayload<ResolversTypes["SetupSaveGoogleMapsKeyPayload"]>(async () => {
          const actor = context.getActor();
          await drivingDistances.saveGoogleMapsKey(actor, key);
          return { setup: await readSetup(actor) };
        }, ["INVALID_INPUT", "UNAVAILABLE", "CONFLICT"]),
      removeGoogleMapsKey: (_parent, _args, context) =>
        mutationPayload<ResolversTypes["SetupRemoveGoogleMapsKeyPayload"]>(async () => {
          const actor = context.getActor();
          await drivingDistances.removeGoogleMapsKey(actor);
          return { setup: await readSetup(actor) };
        }, ["CONFLICT"]),
      setReceiptReading: (_parent, { input }, context) =>
        mutationPayload<ResolversTypes["AiSetReceiptReadingPayload"]>(async () => {
          const actor = context.getActor();
          await aiSettings.setReceiptReading(actor, input.allowed);
          return { ai: toGraphql(await aiSettings.read(actor), mode) };
        }, ["UNAVAILABLE"]),
    },
  };
}

/** The `Setup` object for `security`, as `Query.setup` and every setup payload return it. */
export async function readSetupView(
  orm: Orm,
  mode: Mode,
  security: SecurityContext | null,
): Promise<SetupView> {
  const { step, demoExpiresAt, ownerSignInMethod, mailSource, assignment } =
    await instances.readInstance(orm);
  return {
    id: "instance",
    step: STEPS[step],
    mode: MODES[mode],
    // A live setup cookie made the request the setup holder; any other carries no live token.
    holder: security?.isSetupHolder
      ? ("YOU" as const)
      : HOLDERS[await setupSessions.readSetupHolder(orm, { token: null, now: new Date() })],
    // Only the owner learns when their demo ends, also while acting as someone else.
    demoExpiresAt: (security?.actor ?? security?.user)?.isOwner ? demoExpiresAt : null,
    ownerSignInMethod: ownerSignInMethod && OWNER_SIGN_IN_METHODS[ownerSignInMethod],
    // A managed instance always has email once assigned: its own provider, else Broccoli's relay.
    passwordResetByEmail:
      mode === "managed" ? assignment !== null : mailSource !== null && mailSource !== "no_email",
  };
}

/** The `Ai` object; null in a sandbox, which makes no AI decisions. */
function toGraphql(ai: AiConfig | null, mode: Mode): AiView | null {
  if (mode === "sandbox") {
    return null;
  }
  return {
    id: "ai",
    source: ai && AI_SOURCES[ai.source],
    openRouterKey: ai?.openRouterKey ? KEY_ORIGINS[ai.openRouterKey.origin] : null,
  };
}

function toMailGraphql(mail: MailConfig | null) {
  return mail && { id: "mail", ...mail, source: MAIL_SOURCES[mail.source] };
}
