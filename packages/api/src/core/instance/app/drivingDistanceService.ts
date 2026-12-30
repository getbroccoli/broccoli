import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";
import type {
  DrivingDistance,
  DrivingDistances,
  DrivingRoute,
} from "@getbroccoli/sdk/drivingDistances";
import type { SecretBox } from "@getbroccoli/sdk/module";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import { MemoryStore } from "express-rate-limit";

import type { Deployment } from "../../env";
import {
  DrivingDistanceError,
  lookUpThroughRelay,
  lookUpWithGoogle,
} from "../../../integrations/drivingDistances";
import { instanceRepository } from "../db";
import { readInstanceCredential } from "./instanceCredential";

/**
 * Google Maps driving distances: with the key an admin saved on a self-hosted instance, through
 * Broccoli's relay on a managed one, never in a sandbox. Nothing Google answers is stored.
 */
export interface DrivingDistanceService extends DrivingDistances {
  /** Whether a Google Maps key is saved; null where there is no key to choose. */
  readGoogleMaps(ctx: SecurityContext): Promise<{ hasKey: boolean } | null>;
  /** Checks the key with a real lookup, then saves it; only a self-hosted instance has one. */
  saveGoogleMapsKey(ctx: SecurityContext, key: string): Promise<void>;
  /** Stops lookups; people type the miles themselves. */
  removeGoogleMapsKey(ctx: SecurityContext): Promise<void>;
}

/** Keeps one person from using up the company's lookups, or running up the owner's Google bill. */
const LOOKUPS_PER_PERSON_PER_DAY = 200;

type Lookup = (route: DrivingRoute) => Promise<DrivingDistance>;

export function createDrivingDistanceService({
  orm,
  secretBox,
  deployment,
  logger,
  googleRoutesUrl,
}: {
  orm: Orm;
  secretBox: SecretBox;
  deployment: Deployment;
  logger: Logger;
  /** Google's Routes API, `https://routes.googleapis.com` in production. */
  googleRoutesUrl: string;
}): DrivingDistanceService {
  const lookups = new MemoryStore();
  lookups.init({ windowMs: 24 * 60 * 60_000 } as Parameters<MemoryStore["init"]>[0]);

  const askGoogle = (key: string, route: DrivingRoute) =>
    lookUpWithGoogle({ url: googleRoutesUrl, key }, route);

  /** How this instance looks distances up now; null when it can't. */
  const readLookup = async (): Promise<Lookup | null> => {
    switch (deployment.mode) {
      case "self_hosted": {
        const encryptedKey = await instanceRepository(orm).readGoogleMapsKey();
        return encryptedKey === null
          ? null
          : (route) => askGoogle(secretBox.decrypt(encryptedKey), route);
      }
      case "managed": {
        const url = deployment.distanceRelayUrl;
        const credential = url ? await readInstanceCredential(orm, secretBox) : null;
        return url && credential ? (route) => lookUpThroughRelay({ url, credential }, route) : null;
      }
      case "sandbox":
        return null;
    }
  };

  const requireKeyChoice = (ctx: SecurityContext) => {
    ctx.requireOwnIdentity();
    ctx.require("MANAGE_WORKSPACE");
    if (deployment.mode !== "self_hosted") {
      throw new ApplicationError("CONFLICT", "Only a self-hosted instance has a Google Maps key.");
    }
  };

  return {
    available: async (ctx) => {
      requireSignedIn(ctx);
      return (await readLookup()) !== null;
    },

    between: async (ctx, route) => {
      requireSignedIn(ctx);
      const lookup = await readLookup();
      if (!lookup) return { status: "unavailable" };
      const userId = ctx.user?.userId;
      if (userId && (await lookups.increment(userId)).totalHits > LOOKUPS_PER_PERSON_PER_DAY) {
        logger.warn({ userId }, "Driving distance lookups limited");
        return { status: "unavailable" };
      }
      const startedAt = Date.now();
      try {
        const distance = await lookup(route);
        logger.info(
          { outcome: distance.status, durationMs: Date.now() - startedAt },
          "Driving distance looked up",
        );
        return distance;
      } catch (error) {
        if (!(error instanceof DrivingDistanceError)) throw error;
        logger.warn(
          {
            httpStatus: error.status,
            keyRefusal: error.keyRefusal,
            durationMs: Date.now() - startedAt,
          },
          "Driving distance lookup failed",
        );
        return { status: "unavailable" };
      }
    },

    readGoogleMaps: async (ctx) => {
      ctx.require("MANAGE_WORKSPACE");
      return deployment.mode === "self_hosted"
        ? { hasKey: (await instanceRepository(orm).readGoogleMapsKey()) !== null }
        : null;
    },

    saveGoogleMapsKey: async (ctx, given) => {
      requireKeyChoice(ctx);
      const key = given.trim();
      if (!key) throw invalidInput([{ field: "key", code: "required" }]);
      // Sent as a header, which takes no other characters.
      if (!/^[\x21-\x7e]+$/.test(key)) throw invalidInput([{ field: "key", code: "rejected" }]);
      try {
        const { status } = await askGoogle(key, SAMPLE_ROUTE);
        if (status !== "found") throw new DrivingDistanceError(200);
      } catch (error) {
        if (!(error instanceof DrivingDistanceError)) throw error;
        const { status, keyRefusal } = error;
        logger.warn({ httpStatus: status, keyRefusal }, "Google Maps key refused");
        throw keyRefusal
          ? invalidInput([{ field: "key", code: keyRefusal }])
          : new ApplicationError("UNAVAILABLE", "Couldn’t reach Google. Try again.");
      }
      await instanceRepository(orm).saveGoogleMapsKey(secretBox.encrypt(key));
      logger.info("Google Maps key saved");
    },

    removeGoogleMapsKey: async (ctx) => {
      requireKeyChoice(ctx);
      await instanceRepository(orm).saveGoogleMapsKey(null);
      logger.info("Google Maps key removed");
    },
  };
}

/** Checks a key; no one's journey. */
const SAMPLE_ROUTE: DrivingRoute = { from: "London, UK", to: "Oxford, UK" };

function requireSignedIn(ctx: SecurityContext): void {
  if (!ctx.user && !ctx.isSystem) ctx.requireSystem();
}
