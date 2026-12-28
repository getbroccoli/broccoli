import { invalidInput } from "@getbroccoli/sdk";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { settingsRepository, type StoredExportSettings } from "../db";
import { MANAGE_SETTINGS } from "./categoryService";
import type { ExpensesDependencies } from "./dependencies";

/** The company's bank account and codes that export formats write. Admins only. */
export interface ExportSettingsService {
  read(ctx: SecurityContext): Promise<StoredExportSettings>;
  /**
   * Sets the named settings and keeps the others; blank text clears one. The account paid from is
   * its name, sort code and number together, or none of them.
   */
  update(ctx: SecurityContext, input: Partial<StoredExportSettings>): Promise<StoredExportSettings>;
}

export function createExportSettingsService({
  orm,
  logger,
}: Pick<ExpensesDependencies, "orm" | "logger">): ExportSettingsService {
  const repository = settingsRepository(orm);
  return {
    async read(ctx) {
      ctx.require(MANAGE_SETTINGS);
      return repository.readExports();
    },
    async update(ctx, input) {
      ctx.require(MANAGE_SETTINGS);
      const changes = parsedChanges(input);
      const saved = await repository.updateExports(changes);
      logger.info({ changed: Object.keys(changes) }, "Changed expense export settings");
      return saved;
    },
  };
}

type Setting = keyof StoredExportSettings;

const PAY_FROM = ["payFromName", "payFromSortCode", "payFromAccountNumber"] as const;

const MAX_NAME_LENGTH = 70;
const LEDGER_CODE = /^.{1,60}$/;
const SAGE_50_TAX_CODE = /^T\d{1,2}$/;

const ALLOWED: Readonly<Record<Setting, RegExp>> = {
  // Banks take no other letters, so a name needs one of these to be left in a file.
  payFromName: new RegExp(`^(?=.*[A-Za-z0-9]).{1,${MAX_NAME_LENGTH}}$`),
  payFromSortCode: /^\d{6}$/,
  payFromAccountNumber: /^\d{8}$/,
  bacsServiceUserNumber: /^\d{6}$/,
  mileageLedgerCode: LEDGER_CODE,
  perDiemLedgerCode: LEDGER_CODE,
  sage50Standard20: SAGE_50_TAX_CODE,
  sage50Reduced5: SAGE_50_TAX_CODE,
  sage50ZeroRated: SAGE_50_TAX_CODE,
  sage50NoVat: SAGE_50_TAX_CODE,
};

function parsedChanges(input: Partial<StoredExportSettings>): Partial<StoredExportSettings> {
  const named = (Object.keys(ALLOWED) as Setting[]).filter((field) => input[field] !== undefined);
  const changes = Object.fromEntries(
    named.map((field) => [field, normalized(field, input[field] ?? "")]),
  ) as Partial<StoredExportSettings>;
  const refused = [
    ...named
      .filter((field) => changes[field] && !ALLOWED[field].test(changes[field]))
      .map((field) => ({ field, code: "invalid" })),
    ...missingFromAccount(changes).map((field) => ({ field, code: "required" })),
  ];
  if (refused.length > 0) throw invalidInput(refused);
  return changes;
}

function normalized(field: Setting, value: string): string | null {
  const text = value.trim();
  if (field === "payFromSortCode" || field === "payFromAccountNumber") {
    return text.replace(/[\s-]/g, "") || null;
  }
  return (field.startsWith("sage50") ? text.toUpperCase() : text) || null;
}

/** The parts still needed when only some of the account paid from is given. */
function missingFromAccount(changes: Partial<StoredExportSettings>): Setting[] {
  if (PAY_FROM.every((field) => changes[field] === undefined)) return [];
  const missing = PAY_FROM.filter((field) => !changes[field]);
  return missing.length === PAY_FROM.length ? [] : missing;
}
