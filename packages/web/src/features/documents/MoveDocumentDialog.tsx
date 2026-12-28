import { useState } from "react";
import { PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { FieldError } from "@getbroccoli/web-sdk/ui";

import {
  DocumentListDocument,
  MoveDocumentDocument,
  type MoveDocumentMutation,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { DOCUMENT_SECTIONS, type DocumentRow, type DocumentSubject, placeDocument } from "./cache";
import { documentUploadErrorText, refusalText } from "./documentRefusal";
import { leftOutText } from "./documentsBulk";
import { DocumentFieldDialog } from "./DocumentFieldDialog";
import { documentsText } from "./folderRows";
import { placeKey, placeOptions } from "./folderTree";
import { PlacePicker } from "./PlacePicker";
import { useDocumentSections } from "./useDocumentSections";
import { useEachDocument } from "./useEachDocument";

type Props = {
  /** Whose documents these are: a folder holds one employee's, or the company's. */
  employee: DocumentSubject;
  documents: readonly DocumentRow[];
  /** Runs for each document moved, while the others may still wait. */
  onMoved?: (id: string) => void;
  onClose: () => void;
};

/** Asks which category or folder documents go to; a refused place shows under the tree. */
export function MoveDocumentDialog({ employee, documents, onMoved, onClose }: Props) {
  const places = new Set(documents.map((document) => placeKey(placeOf(document))));
  // Documents from several places have no current one to mark or start at.
  const current = places.size === 1 ? placeOf(documents[0]!) : null;
  const [target, setTarget] = useState(current);
  const sections = useDocumentSections(employee);
  const [move] = usePayloadMutation(MoveDocumentDocument, {
    update: (cache, { data }) => {
      const changed = data?.documents.moveDocument.document;
      if (changed) placeDocument(cache, employee, changed);
    },
  });
  const { run, running, left, error } = useEachDocument({
    documents,
    change: async (document) => {
      if (!target || placeKey(placeOf(document)) === placeKey(target)) return;
      await move({ variables: { input: { id: document.id, ...target } } });
    },
    onChanged: onMoved,
    // The People tab's list pages on the server, and folders count their documents.
    refetch: [DocumentListDocument, ...DOCUMENT_SECTIONS],
  });
  const code = placeRefusal(error);
  const leftOut = (reason: string | null) =>
    leftOutText("documents.move.leftOut", { left: left.length, total: documents.length }, reason);
  const key = target && placeKey(target);

  return (
    <DocumentFieldDialog
      title={
        documents.length === 1
          ? t("documents.move.title", { name: documents[0]!.name })
          : t("documents.move.titleSeveral", { documents: documentsText(left.length) })
      }
      submitLabel={t("documents.move.submit")}
      loading={running}
      unchanged={!target || (current !== null && key === placeKey(current))}
      failure={code ? null : leftOut(refusalText(error))}
      onClose={onClose}
      onSubmit={() => void run().then((moved) => moved && onClose())}
    >
      <div className="flex flex-col gap-2">
        <PlacePicker
          label={t("documents.add.folder")}
          options={placeOptions(sections ?? [])}
          value={key ?? ""}
          current={current && placeKey(current)}
          onChange={({ category, folderId }) => setTarget({ category, folderId })}
        />
        {sections && sections.length > 1 && (
          <p className="text-[13px] text-muted-foreground">{t(visibilityHint(documents))}</p>
        )}
        <FieldError
          id="document-move-error"
          message={code ? (leftOut(documentUploadErrorText(code)) ?? undefined) : undefined}
        />
      </div>
    </DocumentFieldDialog>
  );
}

function placeOf({ category, folderId }: DocumentRow) {
  return { category: category.key, folderId: folderId ?? null };
}

/** The code of a refusal the chosen place caused; undefined for any other failure. */
function placeRefusal(error: unknown): string | undefined {
  if (!(error instanceof PayloadFailure)) return undefined;
  const refused = error.payloadError as MoveDocumentMutation["documents"]["moveDocument"]["error"];
  const fields = refused?.__typename === "InvalidInputError" ? refused.fields : [];
  return fields.find(({ field }) => field === "category" || field === "folderId")?.code;
}

/** Whether another category changes who can see the documents; one shared on its own keeps its readers. */
function visibilityHint(documents: readonly DocumentRow[]) {
  const keepsReaders = documents.every(({ visibility }) => visibility);
  if (documents.length > 1) {
    return keepsReaders ? "documents.move.hintSeveral" : "documents.move.categoryHintSeveral";
  }
  return keepsReaders ? "documents.move.hint" : "documents.move.categoryHint";
}
