import { X } from "@phosphor-icons/react";
import { formatCalendarDate } from "@getbroccoli/web-sdk/format";
import {
  Button,
  buttonVariants,
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { type DocumentCategoryChoice, type DocumentRow } from "./cache";
import { DocumentMenu } from "./DocumentMenu";

type Props = {
  employeeId: string;
  /** The employee whose document it is, named in the delete confirmation. */
  employeeName: string;
  document: DocumentRow;
  categories: readonly DocumentCategoryChoice[];
  onClose: () => void;
};

/** A document over the panel: PDF and images inline, other types a Download button; who added it and when. */
export function DocumentPreview({
  employeeId,
  employeeName,
  document,
  categories,
  onClose,
}: Props) {
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent>
        <header className="flex items-start gap-3 border-b border-border p-4">
          <div className="min-w-0 flex-1">
            <SheetTitle className="truncate">{document.name}</SheetTitle>
          </div>
          <DocumentMenu
            employeeId={employeeId}
            employeeName={employeeName}
            document={document}
            categories={categories}
          />
          <SheetClose
            render={
              <Button variant="ghost" size="icon-sm" aria-label={t("documents.preview.close")} />
            }
          >
            <X />
          </SheetClose>
        </header>
        <div className="flex min-h-0 flex-1 flex-col">
          {document.opensInline ? (
            document.mimeType === "application/pdf" ? (
              <iframe src={document.url} title={document.name} className="size-full" />
            ) : (
              <div className="flex flex-1 overflow-auto p-4">
                <img
                  src={document.url}
                  alt={document.name}
                  className="m-auto max-h-full max-w-full object-contain"
                />
              </div>
            )
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
              <p className="max-w-sm text-sm text-muted-foreground">
                {t("documents.preview.noPreview")}
              </p>
              <a
                href={document.url}
                download={document.name}
                className={buttonVariants({ size: "sm", variant: "outline" })}
              >
                {t("documents.preview.download")}
              </a>
            </div>
          )}
        </div>
        <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border p-4 text-sm">
          <p className="font-medium">{document.category.name}</p>
          <p className="text-muted-foreground">{addedText(document)}</p>
        </footer>
      </SheetContent>
    </Sheet>
  );
}

/** Who added the document and on which day, in one sentence. */
function addedText(document: DocumentRow): string {
  const date = formatCalendarDate(document.addedAt.slice(0, 10)) ?? "";
  const { addedBy } = document;
  return addedBy
    ? t("documents.preview.addedBy", {
        name: `${addedBy.firstName} ${addedBy.lastName}`,
        date,
      })
    : t("documents.preview.addedOn", { date });
}
