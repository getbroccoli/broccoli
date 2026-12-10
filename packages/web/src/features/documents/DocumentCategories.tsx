import { byteSizeText } from "@getbroccoli/web-sdk/format";
import { Button } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import { t } from "@/i18n";

import { AddDocumentDialog } from "./AddDocumentDialog";
import { type DocumentCategorySection, type DocumentSubject } from "./cache";
import { documentAddedOn } from "./documentAddedOn";
import { DocumentMenu } from "./DocumentMenu";
import { DocumentPreview } from "./DocumentPreview";

type Props = {
  /** The employee whose documents these are, or null for the company's. */
  employee: DocumentSubject;
  canAdd: boolean;
  sections: readonly DocumentCategorySection[];
  /** The section's accessible name; where no title shows, the panel's tab names it. */
  label: string;
  /** The heading above the grid, where the section needs one. */
  title?: string;
  /** What the section says when it lists no category. */
  empty: string;
  /** Runs once the route stored a document, so the section reads the list again. */
  onAdded: () => void;
};

/** A section's documents by category, its Add document button and a row's preview. */
export function DocumentCategories({
  employee,
  canAdd,
  sections,
  label,
  title,
  empty,
  onAdded,
}: Props) {
  const [adding, setAdding] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const categories = sections.map(({ category }) => category);
  const preview = sections.flatMap(({ documents }) => documents).find(({ id }) => id === previewId);

  return (
    <section aria-label={label} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {title && (
          <h2 className="mr-auto text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
            {title}
          </h2>
        )}
        {canAdd && (
          <Button size="xs" variant="outline" onClick={() => setAdding(true)}>
            {t("documents.section.add")}
          </Button>
        )}
      </div>
      {sections.length === 0 && <p className="text-sm text-muted-foreground">{empty}</p>}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(18rem,1fr))] items-start gap-4">
        {sections.map(({ category, documents: rows }) => (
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
                      {documentAddedOn(document.addedAt)}
                    </span>
                    <DocumentMenu employee={employee} document={document} categories={categories} />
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
        employee={employee}
        categories={categories}
        onAdded={onAdded}
      />
      {preview && (
        <DocumentPreview
          employee={employee}
          document={preview}
          categories={categories}
          onClose={() => setPreviewId(null)}
        />
      )}
    </section>
  );
}
