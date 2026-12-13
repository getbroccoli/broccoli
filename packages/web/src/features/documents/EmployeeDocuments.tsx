import { useCache, useQuery } from "@getbroccoli/web-sdk/data";
import { Button } from "@getbroccoli/web-sdk/ui";

import { EmployeeDocumentsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { forgetHistoryLines } from "./cache";
import { DocumentCategories } from "./DocumentCategories";

type Props = {
  employeeId: string;
  /** The heading above the grid; a panel's Documents tab names the section instead. */
  title?: string;
};

/** One employee's documents: every category the viewer reads, Add document and a row's preview. */
export function EmployeeDocuments({ employeeId, title }: Props) {
  const cache = useCache();
  const { data, error, refetch } = useQuery(EmployeeDocumentsDocument, {
    variables: { id: employeeId },
  });
  const employee = data?.employee;
  const documents = employee?.documents;

  if (error && !documents) {
    // In place: the panel may hold unsaved edits.
    return (
      <p role="alert" className="flex items-center gap-2 text-sm text-muted-foreground">
        {t("documents.section.error")}
        <Button variant="ghost" size="sm" onClick={() => void refetch()}>
          {t("documents.section.retry")}
        </Button>
      </p>
    );
  }
  // A viewer who may read none of the employee's documents sees no section.
  if (!employee || !documents) return null;

  return (
    <DocumentCategories
      employee={{ id: employee.id, firstName: employee.firstName }}
      canAdd={documents.canAdd}
      sections={documents.categories}
      label={t("documents.section.title")}
      title={title}
      empty={t("documents.section.empty")}
      onAdded={() => {
        // The route's answer lacks what a row needs, such as its access; the list reloads once.
        forgetHistoryLines(cache);
        void refetch();
      }}
    />
  );
}
