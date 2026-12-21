import { useState } from "react";
import { useCache, useQuery } from "@getbroccoli/web-sdk/data";

import { EmployeeDocumentsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { forgetDocumentList, forgetHistoryLines } from "./cache";
import { DocumentFolders } from "./DocumentFolders";
import type { DocumentPlace } from "./folderTree";

type Props = {
  employeeId: string;
  /**
   * The section's name and first breadcrumb step. Left out: the person's name after a parent step,
   * as on People, and "Documents" otherwise, as in the panel.
   */
  label?: string;
  /** The root search field's placeholder. */
  searchLabel?: string;
  /** The open place, where the page keeps it in its URL; the section keeps its own otherwise. */
  place?: DocumentPlace;
  onPlaceChange?: (place: DocumentPlace) => void;
  /** A step before the section's root, such as People before a person's folders. */
  parent?: { label: string; onOpen: () => void };
};

/** One employee's documents as folders and files, with Add document and a document's preview. */
export function EmployeeDocuments({ employeeId, label, searchLabel, parent, ...props }: Props) {
  const cache = useCache();
  const [ownPlace, setOwnPlace] = useState<DocumentPlace>({});
  const { data, error, refetch } = useQuery(EmployeeDocumentsDocument, {
    variables: { id: employeeId },
  });
  const employee = data?.employee;
  const documents = employee?.documents;
  // A viewer who may read none of the employee's documents sees no section; on the People tab they
  // see the empty list with the way back.
  if (data && !documents && !parent) return null;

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
      searchLabel={
        searchLabel ?? t("documents.folders.searchOf", { name: employee ? employee.firstName : "" })
      }
      empty={t("documents.section.empty")}
      place={props.place ?? ownPlace}
      onPlaceChange={props.onPlaceChange ?? setOwnPlace}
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
