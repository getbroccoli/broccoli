import type { RecordExportContent, RecordExportRegistration } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { settingsRepository } from "../../db";
import {
  type ExportClaim,
  quickBooksBills,
  sage50Bills,
  sageAccountingBills,
  usableClaims,
} from "../../domain";
import type { ExpensesDependencies } from "../dependencies";
import { CLAIM_EXPORT } from "./claimExport";
import { claimLinesExport } from "./claimLinesExport";
import { readSupplierCodes } from "./personFields";
import { readExportClaims } from "./readExportClaims";

type Deps = Pick<ExpensesDependencies, "orm" | "employees" | "records" | "companyCurrency">;

/** Claims for accounts, one row per line: as plain rows, and as bills for the apps UK companies use. */
export function accountingExports(deps: Deps): Record<string, RecordExportRegistration> {
  const settings = settingsRepository(deps.orm);
  const supplierCodes = (ctx: SecurityContext, claims: readonly ExportClaim[]) =>
    readSupplierCodes(deps.records, ctx, [...new Set(claims.map(({ person }) => person.id))]);
  const bills = (
    label: string,
    write: (ctx: SecurityContext, claims: ExportClaim[]) => Promise<RecordExportContent>,
  ): RecordExportRegistration => ({
    ...CLAIM_EXPORT,
    label,
    summary: "one row per line",
    write: async (ctx, claimIds) => {
      const { usable, problems } = usableClaims(await readExportClaims(deps, ctx, claimIds), {
        paid: true,
        currency: await deps.companyCurrency.read(ctx),
      });
      const content = await write(ctx, usable);
      return { ...content, problems: [...problems, ...(content.problems ?? [])] };
    },
  });
  return {
    "expenses.lines": claimLinesExport(deps),
    "expenses.sage_50": bills("Sage 50", async (ctx, claims) => {
      const codes = await settings.readExports();
      return sage50Bills(
        { claims, supplierCodes: await supplierCodes(ctx, claims) },
        {
          standard_20: codes.sage50Standard20,
          reduced_5: codes.sage50Reduced5,
          zero_rated: codes.sage50ZeroRated,
          no_vat: codes.sage50NoVat,
        },
      );
    }),
    "expenses.sage_accounting": bills("Sage Accounting", async (ctx, claims) =>
      sageAccountingBills(
        { claims, supplierCodes: await supplierCodes(ctx, claims) },
        await settings.read(),
      ),
    ),
    "expenses.quickbooks_online": {
      ...bills("QuickBooks Online", (_, claims) => Promise.resolve(quickBooksBills({ claims }))),
      note: "In QuickBooks, choose amounts exclusive of VAT and match Line Tax Amount to the VAT amount. It advises up to 100 claims at a time.",
    },
  };
}
