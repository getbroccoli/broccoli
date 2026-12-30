import { eq, isNull, sql } from "drizzle-orm";
import { type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import { user } from "../../auth";
import {
  type AiSource,
  Instance,
  type MailSource,
  type ManagedAssignment,
  type OwnerSignInMethod,
  type SetupSession,
  type SetupStep,
} from "../domain";
import { instance } from "./instanceTable";

/** The instance row in Postgres, through the pool or inside a transaction. */
export interface InstanceRepository {
  /** The whole instance row in one read. */
  readInstance(): Promise<Instance>;
  /** As `readInstance`, locking the row until the transaction ends. */
  lockInstance(): Promise<Instance>;
  /** The owner's id, sign-in email and display name, or null before an owner exists. */
  readOwner(): Promise<{ userId: string; email: string; name: string } | null>;
  /** Sets the user's display name. */
  setUserName(userId: string, name: string): Promise<void>;
  saveSetupSession(session: SetupSession): Promise<void>;
  clearSetupSession(): Promise<void>;
  saveDemoExpiresAt(expiresAt: Date | null): Promise<void>;
  setAssignment(assignment: ManagedAssignment): Promise<void>;
  /** The managed instance's encrypted Broccoli AI credential; null before init stored one. */
  readInstanceCredential(): Promise<string | null>;
  saveInstanceCredential(encryptedCredential: string): Promise<void>;
  setOwner(userId: string, step: SetupStep): Promise<void>;
  /** A user with no account, so nothing signs in as them but a session made for them. */
  insertCredentiallessUser(owner: { id: string; name: string; email: string }): Promise<void>;
  /** Stores the owner's sign-in method unless one is stored already. */
  saveOwnerSignInMethod(method: OwnerSignInMethod): Promise<void>;
  /** When the owner turned receipt reading on; null while it is off. */
  readReceiptReadingAllowedAt(): Promise<Date | null>;
  /** Stores when the owner turned receipt reading on, or null to turn it off. */
  storeReceiptReadingAllowedAt(allowedAt: Date | null): Promise<void>;
  /** Removes the owner and moves setup to `step`. */
  clearOwner(step: SetupStep): Promise<void>;
  /** Moves the step from `from` to `to`; does nothing at any other step. Returns whether it moved. */
  advanceStep(from: SetupStep, to: SetupStep): Promise<boolean>;
  /** The encrypted Broccoli AI token; null before the first one is issued. */
  readBroccoliAiToken(): Promise<string | null>;
  saveBroccoliAiToken(encryptedToken: string | null): Promise<void>;
  readAiSource(): Promise<{ source: AiSource | null; encryptedOpenRouterKey: string | null }>;
  /** Saves the source; a given key replaces the saved one, else it stays. */
  storeAiSource(source: AiSource, encryptedOpenRouterKey?: string): Promise<void>;
  /** The encrypted Google Maps key; null without one. */
  readGoogleMapsKey(): Promise<string | null>;
  saveGoogleMapsKey(encryptedKey: string | null): Promise<void>;
  /** The mail choice; its source is null until the owner chooses. */
  readMailSettings(): Promise<Pick<MailSender, "source" | "from"> & { hasSecret: boolean }>;
  /** The mail choice with its encrypted SMTP URL or Resend key, read together so they match. */
  readMailSender(): Promise<MailSender>;
  /** Replaces the whole mail choice. */
  storeMailSettings(settings: MailSender & { source: MailSource }): Promise<void>;
}

/** The stored mail choice; its source is null until the owner chooses. */
export interface MailSender {
  source: MailSource | null;
  from: string | null;
  encryptedSecret: string | null;
  linkOrigin: string | null;
}

export function instanceRepository(db: Orm | Tx): InstanceRepository {
  const orm = () => ormOf(db);

  const selectInstance = () =>
    orm()
      .select({
        step: instance.setupStep,
        demoExpiresAt: instance.demoExpiresAt,
        aiSource: instance.aiSource,
        mailSource: instance.mailSource,
        ownerSignInMethod: instance.ownerSignInMethod,
        ...sessionColumns,
        // With the owner's id.
        ...assignmentColumns,
      })
      .from(instance);

  return {
    readInstance: async () => toInstance(await selectInstance()),

    lockInstance: async () => toInstance(await selectInstance().for("update")),

    insertCredentiallessUser: async ({ id, name, email }) => {
      await orm().insert(user).values({ id, name, email, emailVerified: false });
    },
    readOwner: async (): Promise<{ userId: string; email: string; name: string } | null> => {
      const [row] = await orm()
        .select({ userId: user.id, email: user.email, name: user.name })
        .from(instance)
        .innerJoin(user, eq(user.id, instance.ownerUserId));
      return row ?? null;
    },

    setUserName: async (userId, name): Promise<void> => {
      await orm().update(user).set({ name }).where(eq(user.id, userId));
    },

    saveSetupSession: async ({ tokenHash, expiresAt }: SetupSession): Promise<void> => {
      await orm().update(instance).set({ setupTokenHash: tokenHash, setupExpiresAt: expiresAt });
    },

    clearSetupSession: async (): Promise<void> => {
      await orm().update(instance).set({ setupTokenHash: null, setupExpiresAt: null });
    },

    saveDemoExpiresAt: async (expiresAt: Date | null): Promise<void> => {
      await orm().update(instance).set({ demoExpiresAt: expiresAt });
    },

    setAssignment: async ({
      companyId,
      publicOrigin,
      websiteOrigin,
    }: ManagedAssignment): Promise<void> => {
      await orm().update(instance).set({
        managedCompanyId: companyId,
        managedPublicOrigin: publicOrigin,
        managedWebsiteOrigin: websiteOrigin,
      });
    },

    readInstanceCredential: async (): Promise<string | null> => {
      const [row] = await orm()
        .select({ credential: instance.encryptedInstanceCredential })
        .from(instance);
      return row?.credential ?? null;
    },

    saveInstanceCredential: async (encryptedCredential: string): Promise<void> => {
      await orm().update(instance).set({ encryptedInstanceCredential: encryptedCredential });
    },

    setOwner: async (userId: string, step: SetupStep): Promise<void> => {
      await orm().update(instance).set({ ownerUserId: userId, setupStep: step });
    },

    saveOwnerSignInMethod: async (method: OwnerSignInMethod): Promise<void> => {
      await orm()
        .update(instance)
        .set({ ownerSignInMethod: method })
        .where(isNull(instance.ownerSignInMethod));
    },

    clearOwner: async (step: SetupStep): Promise<void> => {
      await orm().update(instance).set({ ownerUserId: null, setupStep: step });
    },

    readReceiptReadingAllowedAt: async (): Promise<Date | null> => {
      const [row] = await orm()
        .select({ allowedAt: instance.aiReceiptReadingAllowedAt })
        .from(instance);
      return row?.allowedAt ?? null;
    },

    storeReceiptReadingAllowedAt: async (allowedAt: Date | null): Promise<void> => {
      await orm().update(instance).set({ aiReceiptReadingAllowedAt: allowedAt });
    },

    advanceStep: async (from: SetupStep, to: SetupStep): Promise<boolean> => {
      const result = await orm()
        .update(instance)
        .set({ setupStep: to })
        .where(eq(instance.setupStep, from));
      return (result.rowCount ?? 0) > 0;
    },

    readBroccoliAiToken: async (): Promise<string | null> => {
      const [row] = await orm().select({ token: instance.encryptedBroccoliAiToken }).from(instance);
      return row?.token ?? null;
    },

    saveBroccoliAiToken: async (encryptedToken: string | null): Promise<void> => {
      await orm().update(instance).set({ encryptedBroccoliAiToken: encryptedToken });
    },

    readAiSource: async () => {
      const [row] = await orm()
        .select({
          source: instance.aiSource,
          encryptedOpenRouterKey: instance.encryptedOpenRouterKey,
        })
        .from(instance);
      return row ?? { source: null, encryptedOpenRouterKey: null };
    },

    storeAiSource: async (source: AiSource, encryptedOpenRouterKey?: string): Promise<void> => {
      await orm().update(instance).set({ aiSource: source, encryptedOpenRouterKey });
    },

    readGoogleMapsKey: async () => {
      const [row] = await orm()
        .select({ encryptedKey: instance.encryptedGoogleMapsKey })
        .from(instance);
      return row?.encryptedKey ?? null;
    },

    saveGoogleMapsKey: async (encryptedKey) => {
      await orm().update(instance).set({ encryptedGoogleMapsKey: encryptedKey });
    },

    readMailSettings: async () => {
      const [row] = await orm()
        .select({
          source: instance.mailSource,
          from: instance.mailFrom,
          hasSecret: sql<boolean>`${instance.encryptedMailSecret} is not null`,
        })
        .from(instance);
      return row ?? { source: null, from: null, hasSecret: false };
    },

    readMailSender: async () => {
      const [row] = await orm()
        .select({
          source: instance.mailSource,
          from: instance.mailFrom,
          encryptedSecret: instance.encryptedMailSecret,
          linkOrigin: instance.mailLinkOrigin,
        })
        .from(instance);
      return row ?? { source: null, from: null, encryptedSecret: null, linkOrigin: null };
    },

    storeMailSettings: async ({ source, from, encryptedSecret, linkOrigin }) => {
      await orm().update(instance).set({
        mailSource: source,
        mailFrom: from,
        encryptedMailSecret: encryptedSecret,
        mailLinkOrigin: linkOrigin,
      });
    },
  };
}

const assignmentColumns = {
  ownerUserId: instance.ownerUserId,
  companyId: instance.managedCompanyId,
  publicOrigin: instance.managedPublicOrigin,
  websiteOrigin: instance.managedWebsiteOrigin,
};

const sessionColumns = {
  tokenHash: instance.setupTokenHash,
  expiresAt: instance.setupExpiresAt,
};

function toSetupSession({
  tokenHash,
  expiresAt,
}: {
  tokenHash: string | null;
  expiresAt: Date | null;
}): SetupSession | null {
  // A check constraint keeps both columns null or both set.
  return tokenHash && expiresAt ? { tokenHash, expiresAt } : null;
}

function toAssignment({
  companyId,
  publicOrigin,
  websiteOrigin,
}: {
  companyId: string | null;
  publicOrigin: string | null;
  websiteOrigin: string | null;
}): ManagedAssignment | null {
  // A check constraint keeps the three columns all null or all set.
  return companyId && publicOrigin && websiteOrigin
    ? { companyId, publicOrigin, websiteOrigin }
    : null;
}

function toInstance([row]: {
  ownerUserId: string | null;
  step: SetupStep;
  demoExpiresAt: Date | null;
  aiSource: AiSource | null;
  mailSource: MailSource | null;
  ownerSignInMethod: OwnerSignInMethod | null;
  tokenHash: string | null;
  expiresAt: Date | null;
  companyId: string | null;
  publicOrigin: string | null;
  websiteOrigin: string | null;
}[]): Instance {
  if (!row) {
    throw new Error("The instance row is missing; migrations insert it");
  }
  return new Instance({
    ownerUserId: row.ownerUserId,
    step: row.step,
    setupSession: toSetupSession(row),
    demoExpiresAt: row.demoExpiresAt,
    aiSource: row.aiSource,
    mailSource: row.mailSource,
    assignment: toAssignment(row),
    ownerSignInMethod: row.ownerSignInMethod,
  });
}
