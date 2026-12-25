import { sql } from "drizzle-orm";
import { type Orm, ormOf, type Tx } from "@getbroccoli/sdk/db";

import { createFileStorageService } from "../../../core/files";
import type { RasterImage } from "../../../utils";
import { company } from "./companyTable";

const fileStorage = createFileStorageService();

/** The company stored in Postgres, through the pool or inside a transaction. */
export interface CompanyRepository {
  read(): Promise<CompanyRecord>;
  saveName(name: string): Promise<void>;
  /** Serialises edits to one link and returns its value before the edit. */
  savePluginUrl(
    field: "chatgptPluginUrl" | "claudePluginUrl",
    url: string | null,
  ): Promise<string | null>;
  /**
   * Stores the first brand lookup's result, with its logo, if any; does nothing once a lookup
   * was stored, so a repeated or late lookup never overrides the owner's changes.
   */
  saveBrandOnce(brandName: string | null, logo: RasterImage | null): Promise<void>;
  /**
   * Stores the owner's own logo, or none, and deletes the previous logo's file. Also counts
   * as the first lookup, so a lookup still running cannot replace it.
   */
  replaceLogo(logo: RasterImage | null): Promise<void>;
}

export interface CompanyRecord {
  name: string | null;
  currency: string;
  chatgptPluginUrl: string | null;
  claudePluginUrl: string | null;
  brandName: string | null;
  logoFileId: string | null;
}

export function companyRepository(db: Orm | Tx): CompanyRepository {
  const orm = () => ormOf(db);
  return {
    read: async (): Promise<CompanyRecord> => {
      const [row] = await orm()
        .select({
          name: company.name,
          currency: company.currency,
          chatgptPluginUrl: company.chatgptPluginUrl,
          claudePluginUrl: company.claudePluginUrl,
          brandName: company.brandName,
          logoFileId: company.logoFileId,
        })
        .from(company);
      if (!row) {
        throw new Error("The company row is missing; migrations insert it");
      }
      return row;
    },

    saveName: async (name: string): Promise<void> => {
      await orm().update(company).set({ name });
    },

    async savePluginUrl(field, url) {
      const [row] = await orm().select({ previous: company[field] }).from(company).for("update");
      if (!row) throw new Error("The company row is missing; migrations insert it");
      if (row.previous !== url)
        await orm()
          .update(company)
          .set({ [field]: url });
      return row.previous;
    },

    saveBrandOnce: async (brandName: string | null, logo: RasterImage | null): Promise<void> => {
      const [current] = await orm()
        .select({ brandLookedUpAt: company.brandLookedUpAt })
        .from(company)
        .for("update");
      if (current?.brandLookedUpAt) {
        return;
      }
      const logoFileId = logo && (await storeLogo(db, logo));
      await orm()
        .update(company)
        .set({ brandName, brandLookedUpAt: sql`now()`, ...(logoFileId && { logoFileId }) });
    },

    replaceLogo: async (logo: RasterImage | null): Promise<void> => {
      const [current] = await orm()
        .select({ logoFileId: company.logoFileId })
        .from(company)
        .for("update");
      const logoFileId = logo && (await storeLogo(db, logo));
      await orm()
        .update(company)
        .set({ logoFileId, brandLookedUpAt: sql`coalesce(${company.brandLookedUpAt}, now())` });
      // After the update: a file the company still references cannot be deleted.
      await fileStorage.deleteFiles(db, current?.logoFileId ? [current.logoFileId] : []);
    },
  };
}

/** Locks the company row and returns its previous currency when changed. */
export async function saveCompanyCurrency(tx: Tx, currency: string): Promise<string | null> {
  const orm = ormOf(tx);
  const [row] = await orm.select({ currency: company.currency }).from(company).for("update");
  if (!row) throw new Error("The company row is missing; migrations insert it");
  if (row.currency === currency) return null;
  await orm.update(company).set({ currency });
  return row.currency;
}

function storeLogo(db: Orm | Tx, logo: RasterImage): Promise<string> {
  return fileStorage.storeFile(db, { content: logo.bytes, mimeType: logo.mimeType });
}
