import { useQuery } from "@apollo/client/react";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";

import { DocumentCategorySettingsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { DocumentCategoryList } from "./DocumentCategoryList";

/** Settings › Documents: the categories employee and company documents belong in, and who reaches each. */
export function DocumentCategorySettings() {
  // Who reaches a category and its document count change elsewhere, so the list reloads whenever shown.
  const { data, error, refetch } = useQuery(DocumentCategorySettingsDocument, {
    fetchPolicy: "cache-and-network",
  });

  return (
    <section aria-labelledby="document-category-settings-title" className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2 id="document-category-settings-title" className="text-lg font-semibold">
          {t("settings.documents.title")}
        </h2>
        <p className="max-w-[62ch] text-sm text-muted-foreground">
          {t("settings.documents.description")}
        </p>
      </div>
      {data ? (
        <>
          <DocumentCategoryList
            kind="EMPLOYEE_DOCUMENTS"
            title={t("settings.documents.employeeDocuments")}
            categories={data.documentCategorySettings.filter(
              ({ kind }) => kind === "EMPLOYEE_DOCUMENTS",
            )}
            onStale={() => void refetch()}
          />
          <DocumentCategoryList
            kind="COMPANY_DOCUMENTS"
            title={t("settings.documents.companyDocuments")}
            categories={data.documentCategorySettings.filter(
              ({ kind }) => kind === "COMPANY_DOCUMENTS",
            )}
            onStale={() => void refetch()}
          />
          <p className="text-[13px] text-muted-foreground">{t("settings.documents.ownerNote")}</p>
        </>
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm text-destructive">{t("settings.documents.loadFailed")}</p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
            {t("settings.documents.retry")}
          </Button>
        </div>
      ) : (
        <Skeleton className="h-[240px] rounded-xl" />
      )}
    </section>
  );
}
