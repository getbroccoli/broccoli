import type { Logger } from "@getbroccoli/sdk";
import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import { parseCurrencyCode } from "@getbroccoli/sdk/money";
import type { Orm, Transact, Tx } from "@getbroccoli/sdk/db";
import type { FieldChange } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { createFileStorageService, type StoredFile } from "../../../core/files";
import { createRecordHistoryService } from "../../../core/records";
import {
  createInstanceService,
  createOwnerService,
  createSetupStepService,
} from "../../../core/instance";
import type { BrandLookup } from "../../../integrations/brandLookup";
import { normalizeImage, type RasterImage } from "../../../utils";
import { type CompanyRecord, companyRepository, saveCompanyCurrency } from "../db";
import {
  type AgentPluginClient,
  parseAgentPluginUrl,
  companyDomain,
  parseCompanyName,
  suggestName,
} from "../domain";

const fileStorage = createFileStorageService();
const instances = createInstanceService();
const owners = createOwnerService();
const setupSteps = createSetupStepService();
const recordHistory = createRecordHistoryService();

/** The largest company logo Broccoli stores. */
export const MAX_LOGO_BYTES = 5 * 1024 * 1024;

/** The company as the owner sees it in the company step and later. */
export interface Company {
  name: string | null;
  currency: string;
  suggestedName: string | null;
  logoFileId: string | null;
  chatgptPluginUrl: string | null;
  claudePluginUrl: string | null;
}

/** Everything that can be done with the company; the adapters call nothing else. */
export interface CompanyService {
  getCompany: (ctx: SecurityContext) => Promise<Company>;
  /** Saves the company's details and, if it is current, completes the company step of setup. */
  update: (ctx: SecurityContext, input: { name: string }) => Promise<Company>;
  /** The company's currency, for anyone signed in and Broccoli itself. */
  readCurrency: (ctx: SecurityContext) => Promise<string>;
  /** Sets the company currency new money amounts start in; admins only. */
  setCurrency: (ctx: SecurityContext, currency: string) => Promise<Company>;
  /** Share or remove the team plugin for one client, without touching anyone’s agent access. */
  setAgentPluginUrl: (
    ctx: SecurityContext,
    client: AgentPluginClient,
    url: string | null,
  ) => Promise<Company>;
  /** Replaces the company logo with an image the owner uploaded. */
  saveLogo: (ctx: SecurityContext, bytes: Buffer) => Promise<Company>;
  removeLogo: (ctx: SecurityContext) => Promise<Company>;
  /** The current logo's file, or null when `fileId` is not the current logo. */
  readLogo: (ctx: SecurityContext, fileId: string) => Promise<StoredFile | null>;
  /**
   * Looks up the brand of the new owner's email domain once and keeps it for the
   * company step; an owner created after that step, as self-hosted setup does, gets
   * none. A failed lookup is logged; the domain suggestion still works.
   */
  detectCompanyNameAndLogo: (
    ctx: SecurityContext,
    owner: { userId: string; email: string },
  ) => Promise<void>;
  /** The stored company, for Broccoli's own emails and pages, such as an invite's. System only. */
  readStoredCompany: (ctx: SecurityContext) => Promise<CompanyRecord>;
}

export function createCompanyService({
  orm,
  transact,
  logger,
  brandLookup,
}: {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  brandLookup: BrandLookup;
}): CompanyService {
  const companies = companyRepository(orm);
  return {
    async getCompany(ctx) {
      requireCompanyRead(ctx);
      return readCompany(orm);
    },
    async update(ctx, input) {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      const name = parseCompanyName(input.name);
      await transact(async (tx) => {
        const before = await companyRepository(tx).read();
        await companyRepository(tx).saveName(name);
        await appendCompanyEdit(ctx, tx, { field: "name", oldValue: before.name, newValue: name });
        await setupSteps.completeCompanyStep(ctx, tx);
      });
      return readCompany(orm);
    },
    async readCurrency(ctx) {
      if (!ctx.user && !ctx.isSystem) ctx.requireSystem();
      return (await companies.read()).currency;
    },
    async setCurrency(ctx, currency) {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      const code = parseCurrencyCode(currency);
      if (!code) {
        logger.warn(
          { field: "currency", outcome: "refused", code: "invalid" },
          "Company setting refused",
        );
        throw invalidInput([{ field: "currency", code: "invalid" }]);
      }
      const { view, changed } = await transact(async (tx) => {
        const oldValue = await saveCompanyCurrency(tx, code);
        if (oldValue !== null) {
          await appendCompanyEdit(ctx, tx, { field: "currency", oldValue, newValue: code });
        }
        return { view: await readCompany(tx), changed: oldValue !== null };
      });
      if (changed) {
        logger.info({ field: "currency", outcome: "changed" }, "Company setting changed");
      }
      return view;
    },
    async setAgentPluginUrl(ctx, client, url) {
      ctx.require("MANAGE_WORKSPACE");
      if (!ctx.user || ctx.actor || ctx.agentConnection) {
        throw new ApplicationError("FORBIDDEN", "Only a signed-in admin can share a plugin.");
      }
      const field = client === "CHATGPT" ? "chatgptPluginUrl" : "claudePluginUrl";
      const newValue = url === null ? null : parseAgentPluginUrl(client, url);
      if (url !== null && !newValue) {
        logger.warn({ field, outcome: "refused", code: "invalid" }, "Company setting refused");
        throw invalidInput([{ field: "url", code: "invalid" }]);
      }
      const view = await transact(async (tx) => {
        const oldValue = await companyRepository(tx).savePluginUrl(field, newValue);
        if (oldValue !== newValue) await appendCompanyEdit(ctx, tx, { field, oldValue, newValue });
        return readCompany(tx);
      });
      logger.info({ field, outcome: newValue ? "shared" : "removed" }, "Company plugin link saved");
      return view;
    },
    async saveLogo(ctx, bytes) {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      const logo = await normalizeImage(bytes, { maxBytes: MAX_LOGO_BYTES });
      if (!logo) {
        throw invalidInput([{ field: "logo", code: "invalid" }]);
      }
      await transact((tx) => replaceLogo(ctx, tx, logo));
      return readCompany(orm);
    },
    async removeLogo(ctx) {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      await transact((tx) => replaceLogo(ctx, tx, null));
      return readCompany(orm);
    },
    async readLogo(ctx, fileId) {
      requireCompanyRead(ctx);
      const { logoFileId } = await companies.read();
      return logoFileId === fileId ? fileStorage.readFile(orm, fileId) : null;
    },
    async detectCompanyNameAndLogo(ctx, { email }) {
      ctx.require("MANAGE_WORKSPACE");
      const domain = companyDomain(email);
      if (!domain || (await instances.readInstance(orm)).step !== "company") {
        return;
      }
      try {
        // The HTTP call runs before the transaction, so no connection or lock waits on it.
        const brand = await brandLookup(domain);
        const logo = brand?.logo
          ? await normalizeImage(brand.logo, { maxBytes: MAX_LOGO_BYTES })
          : null;
        await transact((tx) => companyRepository(tx).saveBrandOnce(brand?.name ?? null, logo));
      } catch (error) {
        logger.warn(
          { err: error },
          "Brand lookup failed; suggesting the company name from the email domain",
        );
      }
    },
    async readStoredCompany(ctx) {
      ctx.requireSystem();
      return companies.read();
    },
  };
}

/** Replaces the logo, or removes it with null, and appends the change to the company's history. */
async function replaceLogo(ctx: SecurityContext, tx: Tx, logo: RasterImage | null): Promise<void> {
  const companies = companyRepository(tx);
  const before = await companies.read();
  await companies.replaceLogo(logo);
  const after = await companies.read();
  await appendCompanyEdit(ctx, tx, {
    field: "logoFileId",
    oldValue: before.logoFileId,
    newValue: after.logoFileId,
  });
}

/** Appends someone's edit of the company, so open tabs learn of it. */
function appendCompanyEdit(ctx: SecurityContext, tx: Tx, change: FieldChange): Promise<void> {
  return recordHistory.appendEdits(ctx, tx, "company", "UPDATED", [
    { recordId: "company", changes: [change] },
  ]);
}

/** Everyone signed in sees the company in their workspace menu. */
function requireCompanyRead(ctx: SecurityContext): void {
  if (!ctx.user) {
    ctx.requireSetupAccess("MANAGE_WORKSPACE");
  }
}

/** The stored company with the name suggested from its brand or the owner's email domain. */
async function readCompany(db: Orm | Tx): Promise<Company> {
  const [{ brandName, ...company }, owner] = await Promise.all([
    companyRepository(db).read(),
    owners.readOwner(db),
  ]);
  return {
    ...company,
    suggestedName: suggestName({ brandName, ownerEmail: owner?.email ?? null }),
  };
}
