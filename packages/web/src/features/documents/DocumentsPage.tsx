import { useQuery } from "@apollo/client/react";
import { File } from "@phosphor-icons/react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useCallback, type ReactNode } from "react";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { Tabs, TabsList, TabsPanel, TabsTab, TableState } from "@getbroccoli/web-sdk/ui";

import { CompanyDocumentsDocument, DocumentListDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { CompanyDocuments } from "./CompanyDocuments";
import { DocumentsList } from "./DocumentsList";
import { EmployeeDocuments } from "./EmployeeDocuments";
import {
  type DocumentsListSearch,
  type DocumentsTab,
  toDocumentListVariables,
} from "./documentsListSearch";

/**
 * Documents: the company's, the viewer's own, and the other employees' their grants reach. The
 * page header is the caller's, and takes the tab list, which the tabs' state belongs to.
 */
export function DocumentsPage({ header }: { header: (tabs: ReactNode) => ReactNode }) {
  const viewer = useViewer();
  const search = useSearch({ from: "/_authenticated/documents" });
  const navigate = useNavigate({ from: "/documents" });
  const writeSearch = useCallback(
    (patch: Partial<DocumentsListSearch>, replace: boolean) =>
      void navigate({ search: (previous) => ({ ...previous, ...patch }), replace }),
    [navigate],
  );
  // The cached answer shows at once, and the server's current one when it is back: an upload or a
  // category saved in this tab changes them without a nudge.
  const { data, previousData, error, loading, refetch } = useQuery(DocumentListDocument, {
    variables: toDocumentListVariables(search),
    fetchPolicy: "cache-and-network",
  });
  // A category saved in this tab changes it without a nudge.
  const company = useQuery(CompanyDocumentsDocument, { fetchPolicy: "cache-and-network" });
  // Until the answer is back, Company stays offered, so a reload on its tab does not fall back
  // to My documents.
  const listsCompany = (company.data ?? company.previousData)?.companyDocuments !== null;
  // Until the answer is back, People stays offered, so a reload on its tab does not flash My documents.
  const listsPeople = (data ?? previousData)?.documentList !== null;
  const available: DocumentsTab[] = [
    ...(listsCompany ? (["company"] as const) : []),
    ...(viewer.employee ? (["mine"] as const) : []),
    ...(listsPeople ? (["people"] as const) : []),
  ];
  const shown = shownDocumentsTab(search.tab, available);

  const title = t("documents.page.title");
  // One tree for every branch, so the page header keeps the same element when the tabs go away.
  return (
    <Tabs
      value={shown}
      onValueChange={(tab: DocumentsTab) => writeSearch({ tab, after: undefined }, false)}
      className="gap-0"
    >
      {header(
        shown === null ? null : (
          <TabsList aria-label={title}>
            {listsCompany && (
              <TabsTab value="company" className="pt-2">
                {t("documents.page.company")}
              </TabsTab>
            )}
            {available.includes("mine") && (
              <TabsTab value="mine" className="pt-2">
                {t("documents.page.mine")}
              </TabsTab>
            )}
            {listsPeople && (
              <TabsTab value="people" className="pt-2">
                {t("documents.page.people")}
              </TabsTab>
            )}
          </TabsList>
        ),
      )}
      {shown === null && <TableState icon={File} title={t("documents.list.empty")} />}
      <TabsPanel value="company">{listsCompany && <CompanyDocuments />}</TabsPanel>
      <TabsPanel value="mine">
        {viewer.employee && (
          <EmployeeDocuments employeeId={viewer.employee.id} title={t("documents.section.title")} />
        )}
      </TabsPanel>
      <TabsPanel value="people">
        {listsPeople && (
          <DocumentsList
            current={data?.documentList ?? undefined}
            previous={previousData?.documentList ?? undefined}
            error={error}
            loading={loading}
            search={search}
            writeSearch={writeSearch}
            onRetry={() => void refetch()}
          />
        )}
      </TabsPanel>
    </Tabs>
  );
}

/** The tab to show: the one the URL asks for when the viewer has it, else the first they have. */
function shownDocumentsTab(asked: DocumentsTab, available: DocumentsTab[]): DocumentsTab | null {
  return available.includes(asked) ? asked : (available[0] ?? null);
}
