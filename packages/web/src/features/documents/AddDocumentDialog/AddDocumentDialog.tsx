import { type FormEvent, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  FieldError,
  Input,
  Label,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";
import { useFileDrop } from "@/lib/useFileDrop";

import type { DocumentCategorySection, DocumentSubject } from "../cache";
import { documentRefusalOf, documentUploadErrorText } from "../documentRefusal";
import { type DocumentPlace, placeKey, placeOptions, startPlaceKey } from "../folderTree";
import { PlaceSelect } from "../PlacePicker";
import { uploadDocument } from "../uploadDocument";

import { addFiles, chosenFile } from "./addFiles";
import { AddFooter } from "./AddFooter";
import { addedText, notAddedText, submitText } from "./addText";
import { FilesField } from "./FilesField";

type Props = {
  employee: DocumentSubject;
  /** The categories the viewer may add to, with their folders. */
  sections: readonly DocumentCategorySection[];
  /** The place the section is open on, which the Folder field starts on when it is offered. */
  place: DocumentPlace;
  /** The files dropped on the section, listed when the dialog opens. */
  dropped: readonly File[];
  /** Runs once when an add stored at least one document, so the section reads the list again. */
  onAdded: () => void;
  onClose: () => void;
};

/**
 * Asks for files and the category or folder they go to; one file also gets a name, which starts as
 * the file's. Files are sent one at a time, and those the browser or the route refused stay listed
 * with the reason.
 */
export function AddDocumentDialog({ employee, sections, place, dropped, onAdded, onClose }: Props) {
  const options = placeOptions(sections);
  const [files, setFiles] = useState(() => dropped.map(chosenFile));
  // Kept from the opening: the list reloads live, and another folder must not take its place.
  const [chosenKey, setChosenKey] = useState(() => startPlaceKey(options, place));
  const target = options.find((option) => placeKey(option) === chosenKey);
  const [typedName, setTypedName] = useState<string>();
  const [placeError, setPlaceError] = useState<string>();
  // The last add of several files, which keeps the dialog on several when one is left.
  const [batch, setBatch] = useState<{ total: number; left: number }>();
  const [added, setAdded] = useState(false);
  const [stopping, setStopping] = useState(false);
  // Stops the add that runs; null once the dialog is gone, which sends no more files either.
  const stop = useRef<AbortController>(null);
  useEffect(
    () => () => {
      stop.current?.abort();
      stop.current = null;
    },
    [],
  );

  const several = files.length > 1 || batch !== undefined;
  const sendable = files.filter(({ file }) => !documentRefusalOf(file));
  const position = files.findIndex(({ status }) => status === "adding") + 1;
  const adding = position > 0;
  const name = typedName ?? sendable[0]?.file.name ?? "";
  // One file's refusal shows where it belongs: on its card, under Name, or above the buttons.
  const refusal = several ? undefined : files[0]?.refusal;
  const nameError = refusal?.field === "name" ? documentUploadErrorText(refusal.code) : undefined;
  const failure = several
    ? batch && files.some((file) => file.refusal && !documentRefusalOf(file.file))
      ? notAddedText(batch)
      : undefined
    : refusal && !refusal.field && documentUploadErrorText(refusal.code);

  const choose = (chosen: File[]) => {
    if (adding || chosen.length === 0) return;
    setFiles([...files, ...chosen.map(chosenFile)]);
    setTypedName(undefined);
  };
  const { dragging, dropHandlers } = useFileDrop(choose);

  const remove = (index: number) => {
    const left = files.filter((_, at) => at !== index);
    setFiles(left);
    setTypedName(undefined);
    if (left.length === 0) setBatch(undefined);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sendable.length === 0 || adding) return;
    if (!target) {
      // The list reloads live: the folder is gone, or the right to add anywhere is.
      setPlaceError(refusalText(options.length > 0 ? "invalid_folder" : "forbidden", !employee));
      return;
    }
    const total = sendable.length;
    const { signal } = (stop.current = new AbortController());
    setPlaceError(undefined);
    if (several) setBatch({ total, left: total });
    const { category, folderId } = target;
    const { left, placeRefusal } = await addFiles({
      files: sendable,
      signal,
      onProgress: setFiles,
      upload: (file) =>
        uploadDocument({ employee, category, folderId, name: several ? file.name : name, file }),
    });
    const closed = stop.current === null;
    if (left.length < total) {
      setAdded(true);
      onAdded();
    }
    if (left.length === 0) {
      toast.success(addedText(total));
      // A dialog closed meanwhile may have been opened again, which this must not close.
      if (!closed) onClose();
      return;
    }
    if (closed) {
      const refused = placeRefusal ?? left.some(({ refusal }) => refusal);
      if (refused) toast.error(notAddedText({ total, left: left.length }));
      return;
    }
    setFiles(left);
    setStopping(false);
    if (several) setBatch({ total, left: left.length });
    if (placeRefusal) setPlaceError(refusalText(placeRefusal.code, !employee));
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent size="m" {...dropHandlers}>
        <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>
              {several ? t("documents.add.titleSeveral") : t("documents.add.title")}
            </DialogTitle>
          </DialogHeader>
          <FilesField
            files={files}
            several={several}
            dragging={dragging}
            adding={adding}
            onChoose={choose}
            onRemove={remove}
          />
          <div className="flex flex-col gap-2">
            <PlaceSelect
              id="document-add-folder"
              options={options}
              value={target ? placeKey(target) : ""}
              error={placeError}
              disabled={adding}
              onChange={(option) => {
                setChosenKey(placeKey(option));
                setPlaceError(undefined);
              }}
            />
          </div>
          {!several && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="document-add-name">{t("documents.add.name")}</Label>
              <Input
                id="document-add-name"
                value={name}
                maxLength={255}
                aria-invalid={Boolean(nameError)}
                aria-describedby="document-add-name-error"
                onChange={(event) => setTypedName(event.target.value)}
              />
              <FieldError id="document-add-name-error" message={nameError} />
            </div>
          )}
          {employee && (
            <p className="-mt-2 text-[13px] text-muted-foreground">
              {t("documents.add.for", { name: `${employee.firstName} ${employee.lastName}` })}
            </p>
          )}
          <p role="status" className="sr-only">
            {adding && several
              ? submitText(sendable.length, position)
              : batch && !failure && notAddedText(batch)}
          </p>
          {failure && !adding && (
            <p role="alert" className="text-sm text-destructive">
              {failure}
            </p>
          )}
          <AddFooter
            several={several}
            sendable={sendable.length}
            position={position}
            added={added}
            // The last file finishes either way, so there is nothing left to stop.
            canStop={!stopping && position < files.length}
            onStop={() => {
              stop.current?.abort();
              setStopping(true);
            }}
          />
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The sentence for a refusal, which says the company's documents when the add targets them. */
function refusalText(code: string, company: boolean): string {
  return code === "forbidden" && company
    ? t("documents.error.companyForbidden")
    : documentUploadErrorText(code);
}
