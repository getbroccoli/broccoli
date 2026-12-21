import { X } from "@phosphor-icons/react";
import { byteSizeText } from "@getbroccoli/web-sdk/format";
import { FilePreview } from "@getbroccoli/web-sdk/records";
import {
  Button,
  buttonVariants,
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { type DocumentSubject, type DocumentRow } from "./cache";
import { documentAddedOn } from "./documentAddedOn";
import { DocumentFileIcon } from "./DocumentFileIcon";
import { DocumentMenu } from "./DocumentMenu";

type Props = {
  employee: DocumentSubject;
  document: DocumentRow;
  /** Where the document is: "Contract › Changes"; its category alone when left out. */
  path?: string;
  onClose: () => void;
};

/** A document over the panel: PDF and images inline, other types a Download button; who added it and when. */
export function DocumentPreview({ employee, document, path, onClose }: Props) {
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent>
        <header className="flex items-center gap-3 border-b border-border p-4">
          <DocumentFileIcon mimeType={document.mimeType} size={20} />
          <div className="min-w-0 flex-1">
            <SheetTitle className="truncate">{document.name}</SheetTitle>
          </div>
          <DocumentMenu employee={employee} document={document} triggerSize="icon-sm" />
          <SheetClose
            render={
              <Button variant="ghost" size="icon-sm" aria-label={t("documents.preview.close")} />
            }
          >
            <X />
          </SheetClose>
        </header>
        <div className="flex min-h-0 flex-1 flex-col">
          <FilePreview
            name={document.name}
            url={inlineUrl(document)}
            mimeType={document.mimeType}
            opensInline={document.opensInline}
          />
        </div>
        <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border p-4 text-sm">
          <p className="font-medium">{path ?? document.category.name}</p>
          <p className="text-muted-foreground">
            {`${addedText(document)} · ${byteSizeText(document.sizeBytes)}`}
          </p>
          {/* A file that cannot open inline offers Download in the preview area instead. */}
          {document.opensInline && (
            <a
              href={document.url}
              download={document.name}
              className={buttonVariants({ size: "sm", variant: "outline", className: "ml-auto" })}
            >
              {t("documents.row.download")}
            </a>
          )}
        </footer>
      </SheetContent>
    </Sheet>
  );
}

/** Who added the document and on which day, in one sentence. */
function addedText(document: DocumentRow): string {
  const date = documentAddedOn(document.addedAt) ?? "";
  const { addedBy } = document;
  return addedBy
    ? t("documents.preview.addedBy", {
        name: `${addedBy.firstName} ${addedBy.lastName}`,
        date,
      })
    : t("documents.preview.addedOn", { date });
}

/** The URL the panel shows: a PDF without the viewer's own toolbar and page list, which the panel replaces. */
function inlineUrl({ url, mimeType }: DocumentRow): string {
  return mimeType === "application/pdf" ? `${url}#toolbar=0&navpanes=0` : url;
}
