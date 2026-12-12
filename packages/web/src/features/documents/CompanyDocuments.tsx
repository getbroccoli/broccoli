import { useCache, useQuery } from "@getbroccoli/web-sdk/data";
import { Button } from "@getbroccoli/web-sdk/ui";

import { CompanyDocumentsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { forgetHistoryLines } from "./cache";
import { DocumentCategories } from "./DocumentCategories";

/** The Documents page's Company tab: every company category the viewer reads, and its documents. */
export function CompanyDocuments() {
  const cache = useCache();
  // A category saved in Settings in this tab changes it without a nudge, so each visit reads it again.
  const { data, error, refetch } = useQuery(CompanyDocumentsDocument, {
    fetchPolicy: "cache-and-network",
  });
  const companyDocuments = data?.companyDocuments;

  if (error && !companyDocuments) {
    return (
      <p role="alert" className="flex items-center gap-2 text-sm text-muted-foreground">
        {t("documents.section.error")}
        <Button variant="ghost" size="sm" onClick={() => void refetch()}>
          {t("documents.section.retry")}
        </Button>
      </p>
    );
  }
  // A viewer who may read no company category sees no section.
  if (!companyDocuments) return null;

  return (
    <DocumentCategories
      employee={null}
      canAdd={companyDocuments.canAdd}
      sections={companyDocuments.categories}
      label={t("documents.page.company")}
      empty={t("documents.company.empty")}
      onAdded={() => {
        // The route's answer lacks what a row needs, such as its access; the list reloads once.
        forgetHistoryLines(cache);
        void refetch();
      }}
    />
  );
}
