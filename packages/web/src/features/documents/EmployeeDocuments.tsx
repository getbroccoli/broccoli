import { formatCalendarDate } from "@getbroccoli/web-sdk/format";
import { useCache, useQuery } from "@getbroccoli/web-sdk/data";
import { Button } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import { EmployeeDocumentsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { AddDocumentDialog } from "./AddDocumentDialog";
import { forgetHistoryLines } from "./cache";
import { DocumentMenu } from "./DocumentMenu";
import { DocumentPreview } from "./DocumentPreview";

/** The Documents section of one employee's overview: every category, Add document, a row's preview. */
export function EmployeeDocuments({ employeeId }: { employeeId: string }) {
  const cache = useCache();
  const { data, error, refetch } = useQuery(EmployeeDocumentsDocument, {
    variables: { id: employeeId },
    fetchPolicy: "cache-and-network",
  });
  const [adding, setAdding] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const employee = data?.employee;
  const documents = employee?.documents;

  if (error && !documents) {
    // In place: the overview may hold unsaved edits.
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

  const categories = documents.categories.map(({ category }) => category);
  const preview = documents.categories
    .flatMap(({ documents }) => documents)
    .find(({ id }) => id === previewId);

  return (
    <section aria-labelledby="employee-documents" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="employee-documents"
          className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase"
        >
          {t("documents.section.title")}
        </h2>
        {documents.canAdd && (
          <Button size="xs" variant="outline" onClick={() => setAdding(true)}>
            {t("documents.section.add")}
          </Button>
        )}
      </div>
      {documents.categories.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("documents.section.empty")}</p>
      )}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(18rem,1fr))] items-start gap-4">
        {documents.categories.map(({ category, documents: rows }) => (
          <section
            key={category.key}
            aria-label={category.name}
            className="overflow-hidden rounded-xl border border-border"
          >
            <h3 className="border-b border-border/60 bg-sidebar px-3 py-2 text-[13px] font-medium">
              {category.name}
            </h3>
            {rows.length === 0 ? (
              <p className="px-3 py-2 text-sm text-muted-foreground">
                {t("documents.section.emptyCategory")}
              </p>
            ) : (
              <ul className="flex flex-col divide-y divide-border/60 text-sm">
                {rows.map((document) => (
                  <li
                    key={document.id}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2"
                  >
                    <button
                      type="button"
                      title={document.name}
                      onClick={() => setPreviewId(document.id)}
                      className="min-w-0 max-w-full truncate text-left font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      {document.name}
                    </button>
                    <span className="shrink-0 text-muted-foreground">
                      {byteSizeText(document.sizeBytes)}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">
                      {formatCalendarDate(document.addedAt.slice(0, 10))}
                    </span>
                    <DocumentMenu
                      employeeId={employeeId}
                      employeeName={employee.firstName}
                      document={document}
                      categories={categories}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
      <AddDocumentDialog
        open={adding}
        onOpenChange={setAdding}
        employeeId={employeeId}
        categories={categories}
        onAdded={() => {
          // The route's answer lacks what a row needs, such as its access; the list reloads once.
          forgetHistoryLines(cache);
          void refetch();
        }}
      />
      {preview && (
        <DocumentPreview
          employeeId={employeeId}
          employeeName={employee.firstName}
          document={preview}
          categories={categories}
          onClose={() => setPreviewId(null)}
        />
      )}
    </section>
  );
}

/** A document's size as a short label, in bytes below a kilobyte and in megabytes above. */
function byteSizeText(sizeBytes: number): string {
  return sizeBytes < 1024 ? `${sizeBytes} B` : `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}
