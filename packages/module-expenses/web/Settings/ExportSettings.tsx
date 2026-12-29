import { useQuery } from "@getbroccoli/web-sdk/data";
import { Skeleton } from "@getbroccoli/web-sdk/ui";

import { ExpenseExportSettingsDocument } from "../__generated__/graphql";
import { t } from "../i18n";

import { type ExportSettingField, ExportSettingsForm } from "./ExportSettingsForm";

const ACCOUNT_FIELDS: readonly ExportSettingField[] = [
  { name: "payFromName", refused: "settings.exports.payFromName.refused", wide: true },
  { name: "payFromSortCode", refused: "settings.exports.payFromSortCode.refused", digits: true },
  {
    name: "payFromAccountNumber",
    refused: "settings.exports.payFromAccountNumber.refused",
    digits: true,
  },
  {
    name: "bacsServiceUserNumber",
    refused: "settings.exports.bacsServiceUserNumber.refused",
    digits: true,
    wide: true,
  },
];

const CODE_FIELDS: readonly ExportSettingField[] = [
  { name: "mileageLedgerCode", refused: "settings.exports.ledgerCode.refused" },
  { name: "perDiemLedgerCode", refused: "settings.exports.ledgerCode.refused" },
];

const SAGE_50_FIELDS: readonly ExportSettingField[] = [
  { name: "sage50Standard20", refused: "settings.exports.sage50.refused" },
  { name: "sage50Reduced5", refused: "settings.exports.sage50.refused" },
  { name: "sage50ZeroRated", refused: "settings.exports.sage50.refused" },
  { name: "sage50NoVat", refused: "settings.exports.sage50.refused" },
];

/** The account and codes that export files write about the company; each group saves by itself. */
export function ExportSettings() {
  const { data, loading } = useQuery(ExpenseExportSettingsDocument);
  const settings = data?.expenseExportSettings;
  if (!settings) {
    return loading ? (
      <Skeleton className="h-64 rounded-xl" />
    ) : (
      <p role="alert" className="text-sm text-destructive">
        {t("settings.exports.loadFailed")}
      </p>
    );
  }
  return (
    <div className="flex max-w-sm flex-col gap-10">
      <ExportSettingsForm
        title={t("settings.exports.account")}
        hint={t("settings.exports.accountHint")}
        fields={ACCOUNT_FIELDS}
        settings={settings}
      />
      <ExportSettingsForm
        title={t("settings.exports.codes")}
        hint={t("settings.exports.codesHint")}
        fields={CODE_FIELDS}
        settings={settings}
      />
      <ExportSettingsForm
        title={t("settings.exports.sage50")}
        hint={t("settings.exports.sage50Hint")}
        fields={SAGE_50_FIELDS}
        settings={settings}
      />
    </div>
  );
}
