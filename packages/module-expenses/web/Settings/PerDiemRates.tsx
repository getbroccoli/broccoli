import { useQuery } from "@getbroccoli/web-sdk/data";
import { Skeleton } from "@getbroccoli/web-sdk/ui";

import { PerDiemSettingsDocument } from "../__generated__/graphql";
import { t } from "../i18n";

import { PerDiemAbroadRates } from "./PerDiemAbroadRates";
import { PerDiemMeals } from "./PerDiemMeals";
import { PerDiemUkRates } from "./PerDiemUkRates";

/** Per diem day rates: the UK's, each place abroad, and what a provided meal takes off a day abroad. */
export function PerDiemRates() {
  const { data, loading, error } = useQuery(PerDiemSettingsDocument);
  const settings = data?.perDiemSettings;
  return (
    <div className="flex max-w-3xl min-w-0 flex-col gap-8">
      {settings ? (
        <PerDiemUkRates settings={settings} />
      ) : loading ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : (
        <p role="alert" className="text-sm text-destructive">
          {error ? t("settings.perDiem.loadFailed") : null}
        </p>
      )}
      <div className="flex flex-col gap-3">
        <PerDiemAbroadRates />
        {settings && <PerDiemMeals settings={settings} />}
      </div>
    </div>
  );
}
