import { useCache, useQuery } from "@getbroccoli/web-sdk/data";

import { CompanyDocumentsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { forgetHistoryLines } from "./cache";
import { DocumentFolders } from "./DocumentFolders";
import type { FolderLocation } from "./folderTree";

type Props = {
  location: FolderLocation;
  onLocationChange: (patch: Partial<FolderLocation>, replace: boolean) => void;
};

/** The Documents page's Company tab: every company category the viewer reads, as folders and files. */
export function CompanyDocuments({ location, onLocationChange }: Props) {
  const cache = useCache();
  // A category saved in Settings in this tab changes it without a nudge, so each visit reads it again.
  const { data, error, refetch } = useQuery(CompanyDocumentsDocument, {
    fetchPolicy: "cache-and-network",
  });
  const companyDocuments = data?.companyDocuments;
  // A viewer who may read no company category sees no section.
  if (data && !companyDocuments) return null;

  return (
    <DocumentFolders
      employee={null}
      sections={companyDocuments?.categories}
      failed={Boolean(error) && !companyDocuments}
      onRetry={() => void refetch()}
      label={t("documents.company.label")}
      empty={t("documents.company.empty")}
      location={location}
      onLocationChange={onLocationChange}
      onAdded={() => {
        // The route's answer lacks what a row needs, such as its access; the list reloads once.
        forgetHistoryLines(cache);
        void refetch();
      }}
    />
  );
}
