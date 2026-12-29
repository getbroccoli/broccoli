import { useTablePages } from "@getbroccoli/web-sdk/data";
import { useQuery, useReactiveVar } from "@apollo/client/react";
import { File } from "@phosphor-icons/react";
import { useNavigate, useRouteContext, useSearch } from "@tanstack/react-router";
import { useCallback, type ReactNode } from "react";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { Tabs, TabsList, TabsPanel, TabsTab, TableState } from "@getbroccoli/web-sdk/ui";

import {
  CompanyDocumentsDocument,
  DocumentListDocument,
  DocumentPeopleDocument,
} from "@/__generated__/graphql";
import { recordListsRevision } from "@/apollo";
import { t } from "@/i18n";

import { CompanyDocuments } from "./CompanyDocuments";
import { DocumentPeople } from "./DocumentPeople";
import { DocumentsList } from "./DocumentsList";
import { EmployeeDocuments } from "./EmployeeDocuments";
import {
  type DocumentsListSearch,
  type DocumentsTab,
  toDocumentListVariables,
  toDocumentPeopleVariables,
} from "./documentsListSearch";

/**
 * Documents: the company's, the viewer's own, and the other employees' their grants reach. The
 * page header is the caller's, and takes the tab list, which the tabs' state belongs to.
 */
export function DocumentsPage({ header }: { header: (tabs: ReactNode) => ReactNode }) {
  const viewer = useViewer();
  const { me } = useRouteContext({ from: "__root__" });
  const search = useSearch({ from: "/_authenticated/documents" });
  const navigate = useNavigate({ from: "/documents" });
  const writeSearch = useCallback(
    (patch: Partial<DocumentsListSearch>, replace: boolean) =>
      void navigate({ search: (previous) => ({ ...previous, ...patch }), replace }),
    [navigate],
  );
  // A category saved in this tab changes it without a nudge.
  const company = useQuery(CompanyDocumentsDocument, { fetchPolicy: "cache-and-network" });
  // Until the answer is back, Company stays offered, so a reload on its tab does not fall back
  // to My documents.
  const listsCompany = (company.data ?? company.previousData)?.companyDocuments !== null;
  const offered = (listsPeople: boolean): DocumentsTab[] => [
    ...(listsCompany ? (["company"] as const) : []),
    ...(viewer.employee ? (["mine"] as const) : []),
    ...(listsPeople ? (["people"] as const) : []),
  ];
  // The People tab's answer decides whether the tab shows, so every tab reads it; a search in
  // folders is not a search of that list.
  const searchesPeople =
    !search.employeeId && shownDocumentsTab(search.tab, offered(true)) === "people";
  const peopleSearch = searchesPeople ? search : { ...search, ...LEFT_ON_TAB_CHANGE };
  // One of the People tab's views reads.
  const byPerson = search.peopleView === "people";
  const documentList = useQuery(DocumentListDocument, {
    variables: toDocumentListVariables(peopleSearch),
    // The cached answer shows at once, and the server's current one when it is back: an upload or
    // a category saved in this tab changes it without a nudge.
    fetchPolicy: "cache-and-network",
    skip: byPerson,
  });
  const people = useQuery(DocumentPeopleDocument, {
    variables: toDocumentPeopleVariables(peopleSearch),
    // The cached answer shows at once and the server's when it is back; an add or a delete in a
    // person's folders drops it from the cache.
    fetchPolicy: "cache-and-network",
    skip: !byPerson,
  });
  const revision = useReactiveVar(recordListsRevision);
  const peoplePages = useTablePages(
    people,
    (data) => data.documentList?.people,
    (row) => row.employee?.id ?? "",
    { revision },
  );
  const documentPages = useTablePages(
    documentList,
    (data) => data.documentList?.documents,
    (row) => row.id,
    { revision },
  );
  const peopleAnswer = (people.data ?? people.previousData)?.documentList;
  const listAnswer = (documentList.data ?? documentList.previousData)?.documentList;
  // Until the answer is back, People stays offered, so a reload on its tab does not flash My documents.
  const listsPeople = (byPerson ? peopleAnswer : listAnswer) !== null;
  const available = offered(listsPeople);
  // A link HR or a manager copied from someone's folders opens as that person's own documents,
  // also when they have a People tab, whose list leaves them out.
  const linksToMine = viewer.employee && search.employeeId === viewer.employee.id;
  const asked = search.tab === "people" && linksToMine ? "mine" : search.tab;
  const shown = shownDocumentsTab(asked, available);

  const title = t("documents.page.title");
  // One tree for every branch, so the page header keeps the same element when the tabs go away.
  return (
    <Tabs
      value={shown}
      onValueChange={(tab: DocumentsTab) => writeSearch({ ...LEFT_ON_TAB_CHANGE, tab }, false)}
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
      <TabsPanel value="company">
        {listsCompany && <CompanyDocuments location={search} onLocationChange={writeSearch} />}
      </TabsPanel>
      <TabsPanel value="mine">
        {viewer.employee && (
          <EmployeeDocuments
            employeeId={viewer.employee.id}
            label={t("documents.page.mine")}
            unreadable={
              me?.actingAs
                ? t("documents.page.mineWhileActing", { name: me.actingAs.firstName })
                : t("documents.page.mineUnreadable")
            }
            location={search}
            onLocationChange={writeSearch}
          />
        )}
      </TabsPanel>
      <TabsPanel value="people">
        {listsPeople &&
          (search.employeeId ? (
            <EmployeeDocuments
              key={search.employeeId}
              employeeId={search.employeeId}
              location={search}
              onLocationChange={writeSearch}
              parent={{
                label: t("documents.page.people"),
                onOpen: () => writeSearch({ ...LEFT_ON_TAB_CHANGE, tab: "people" }, false),
              }}
            />
          ) : byPerson ? (
            <DocumentPeople
              current={peoplePages.connection}
              more={peoplePages.more}
              previous={people.previousData?.documentList?.people}
              error={people.error}
              loading={people.loading}
              search={search}
              writeSearch={writeSearch}
              onRetry={() => void people.refetch()}
            />
          ) : (
            <DocumentsList
              current={
                documentList.data?.documentList && documentPages.connection
                  ? { ...documentList.data.documentList, documents: documentPages.connection }
                  : undefined
              }
              more={documentPages.more}
              previous={documentList.previousData?.documentList ?? undefined}
              error={documentList.error}
              loading={documentList.loading}
              search={search}
              writeSearch={writeSearch}
              onRetry={() => void documentList.refetch()}
            />
          ))}
      </TabsPanel>
    </Tabs>
  );
}

/** What a tab change leaves behind: the open place, the person, the search and the page. */
const LEFT_ON_TAB_CHANGE = {
  category: undefined,
  folder: undefined,
  everywhere: false,
  employeeId: undefined,
  q: undefined,
  after: undefined,
  filter: [],
} satisfies Partial<DocumentsListSearch>;

/** The tab to show: the one the URL asks for when the viewer has it, else the first they have. */
function shownDocumentsTab(asked: DocumentsTab, available: DocumentsTab[]): DocumentsTab | null {
  return available.includes(asked) ? asked : (available[0] ?? null);
}
