import { useState } from "react";
import { File } from "@phosphor-icons/react";
import { useCache, useQuery } from "@getbroccoli/web-sdk/data";
import { TableState } from "@getbroccoli/web-sdk/ui";

import { EmployeeDocumentsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { forgetDocumentList, forgetHistoryLines } from "./cache";
import { DocumentFolders } from "./DocumentFolders";
import { type FolderLocation, SECTION_ROOT } from "./folderTree";

type Props = {
  employeeId: string;
  /** The section's name and first breadcrumb step. Left out: the person's name. */
  label?: string;
  /** The open place and search, where the page keeps them in its URL; the section keeps its own otherwise. */
  location?: FolderLocation;
  onLocationChange?: (patch: Partial<FolderLocation>, replace: boolean) => void;
  /** A step before the section's root, such as People before a person's folders. */
  parent?: { label: string; onOpen: () => void };
  /** What to say when the viewer may read none of them. Left out: the section shows nothing. */
  unreadable?: string;
};

/** One employee's documents as folders and files, with Add document and a document's preview. */
export function EmployeeDocuments({ employeeId, label, parent, unreadable, ...props }: Props) {
  const cache = useCache();
  const [ownLocation, setOwnLocation] = useState(SECTION_ROOT);
  // A category saved in Settings in this tab changes it without a nudge, so each visit reads it again.
  const { data, error, refetch } = useQuery(EmployeeDocumentsDocument, {
    variables: { id: employeeId },
    fetchPolicy: "cache-and-network",
  });
  const employee = data?.employee;
  const documents = employee?.documents;
  // On the People tab a viewer who may read none sees the empty list with the way back.
  if (data && !documents && !parent) {
    return unreadable ? <TableState icon={File} title={unreadable} /> : null;
  }

  return (
    <DocumentFolders
      employee={
        employee
          ? { id: employee.id, firstName: employee.firstName, lastName: employee.lastName }
          : null
      }
      sections={documents?.categories ?? (data ? [] : undefined)}
      failed={Boolean(error) && !documents}
      onRetry={() => void refetch()}
      label={
        label ??
        (employee ? `${employee.firstName} ${employee.lastName}` : t("documents.section.title"))
      }
      empty={t("documents.section.empty")}
      location={props.location ?? ownLocation}
      onLocationChange={
        props.onLocationChange ??
        ((patch) => setOwnLocation((previous) => ({ ...previous, ...patch })))
      }
      parent={parent}
      onAdded={() => {
        // The route's answer lacks what a row needs, such as its access; the list reloads once.
        forgetHistoryLines(cache);
        forgetDocumentList(cache);
        void refetch();
      }}
    />
  );
}
