import { useQuery } from "@apollo/client/react";
import { WorkspaceMenuDocument } from "@getbroccoli/web-sdk/graphql";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";
import { CompanyDetailsForm } from "./CompanyDetailsForm";

/** The Settings page's Company card: the name and logo first chosen in setup. */
export function CompanyDetailsSettings() {
  const { data, error, refetch } = useQuery(WorkspaceMenuDocument);

  return (
    <section
      aria-labelledby="company-details-title"
      className="flex flex-col gap-3 rounded-xl border p-4"
    >
      <h3 id="company-details-title" className="text-sm font-semibold">
        {t("settings.workspace.company.title")}
      </h3>
      <p className="text-sm text-muted-foreground">{t("settings.workspace.company.description")}</p>
      {data ? (
        <CompanyDetailsForm company={data.company} />
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm text-destructive">{t("settings.workspace.company.loadFailed")}</p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
            {t("settings.workspace.company.retry")}
          </Button>
        </div>
      ) : (
        <Skeleton className="h-64 rounded-lg sm:h-44" />
      )}
    </section>
  );
}
