import { type FormEvent, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  FieldError,
  Input,
  Label,
} from "@getbroccoli/web-sdk/ui";

import type { DocumentVisibility } from "@/__generated__/graphql";
import { t } from "@/i18n";
import { useFileDrop } from "@/lib/useFileDrop";

import type { DocumentCategorySection, DocumentSubject } from "../cache";
import { documentUploadErrorText } from "../documentRefusal";
import { type DocumentPlace, placeKey, placeOptions, startPlaceKey } from "../folderTree";
import { PlaceSelect } from "../PlacePicker";
import { uploadDocument } from "../uploadDocument";

import { addFiles, chosenFile, isSendable } from "./addFiles";
import { AddFooter } from "./AddFooter";
import { addedText, notAddedText, submitText } from "./addText";
import { DocumentChoices } from "./DocumentChoices";
import { FilesField } from "./FilesField";
import { useAddLabels } from "./useAddLabels";

type Props = {
  employee: DocumentSubject;
  /** The categories the viewer sees, with their folders; it offers those they may add to. */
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
 * Asks for files, where they go, who can see them and their labels; one file also gets a name.
 * Files are sent one at a time, and the refused ones stay listed with the reason.
 */
export function AddDocumentDialog({ employee, sections, place, dropped, onAdded, onClose }: Props) {
  const options = placeOptions(sections.filter(({ canAdd }) => canAdd));
  const [files, setFiles] = useState(() => dropped.map(chosenFile));
  // Kept from the opening: the list reloads live, and another folder must not take its place.
  const [chosenKey, setChosenKey] = useState(() => startPlaceKey(options, place));
  const target = options.find((option) => placeKey(option) === chosenKey);
  const section = sections.find(({ category }) => category.key === target?.category);
  // Undefined while the files start with their category's own choice; another folder keeps a choice.
  const [chosenVisibility, setChosenVisibility] = useState<DocumentVisibility>();
  // Sent as shown, so a category changed meanwhile cannot give the files another access.
  const shownVisibility = chosenVisibility ?? section?.category.visibility ?? null;
  const [labelIds, setLabelIds] = useState<readonly string[]>([]);
  const addLabels = useAddLabels(labelIds);
  const [typedName, setTypedName] = useState<string>();
  const [placeError, setPlaceError] = useState<string>();
  // The last add of several files, which keeps the dialog on several when one is left.
  const [batch, setBatch] = useState<{ total: number; left: number }>();
  const [added, setAdded] = useState(false);
  const [stopping, setStopping] = useState(false);
  // Stops the add that runs; null once the dialog is gone or its panel tab hidden, which stops it too.
  const stop = useRef<AbortController>(null);
  useEffect(
    () => () => {
      stop.current?.abort();
      stop.current = null;
    },
    [],
  );

  const several = files.length > 1 || batch !== undefined;
  const sendable = files.filter(isSendable);
  const position = sendable.findIndex(({ status }) => status === "adding") + 1;
  const adding = position > 0;
  const name = typedName ?? sendable[0]?.file.name ?? "";
  // One file's refusal shows where it belongs: on its card, under Name, or above the buttons.
  const refusal = several ? undefined : files[0]?.refusal;
  const nameError = refusal?.field === "name" ? documentUploadErrorText(refusal.code) : undefined;
  const failure = several
    ? batch && files.some((file) => file.refusal)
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
    const total = files.length;
    const { signal } = (stop.current = new AbortController());
    setPlaceError(undefined);
    if (several) setBatch({ total, left: total });
    const { category, folderId } = target;
    const visibility = section?.canChooseVisibility ? (shownVisibility ?? undefined) : undefined;
    const { left, placeRefusal } = await addFiles({
      files,
      signal,
      onProgress: setFiles,
      upload: async (file) => {
        const { documentId, refused } = await uploadDocument({
          employee,
          category,
          folderId,
          name: several ? file.name : name,
          file,
          visibility,
        });
        if (refused) return refused;
        await addLabels(documentId);
        return null;
      },
    });
    if (left.length < total) {
      setAdded(true);
      onAdded();
    }
    if (left.length === 0) {
      toast.success(addedText(total));
      onClose();
      return;
    }
    if (stop.current === null && (placeRefusal || left.some(({ refusal }) => refusal))) {
      toast.error(notAddedText({ total, left: left.length }));
    }
    setFiles(left);
    setStopping(false);
    if (several) setBatch({ total, left: left.length });
    if (placeRefusal) setPlaceError(refusalText(placeRefusal.code, !employee));
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent
        size="m"
        closeLabel={t("documents.dialog.close")}
        // Dropped files need no choosing, so the keyboard starts on what is still asked.
        initialFocus={
          dropped.length > 0
            ? () => document.getElementById(several ? "document-add-folder" : "document-add-name")
            : undefined
        }
        {...dropHandlers}
      >
        <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>
              {several ? t("documents.add.titleSeveral") : t("documents.add.title")}
            </DialogTitle>
            {employee && (
              <DialogDescription>
                {t("documents.add.for", { name: `${employee.firstName} ${employee.lastName}` })}
              </DialogDescription>
            )}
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
          {!several && <NameField name={name} error={nameError} onChange={setTypedName} />}
          <DocumentChoices
            employee={employee}
            section={section}
            several={several}
            disabled={adding}
            visibility={shownVisibility}
            onVisibilityChange={setChosenVisibility}
            labelIds={labelIds}
            onLabelsChange={setLabelIds}
          />
          <p role="status" className="sr-only">
            {adding && several
              ? submitText(sendable.length, position)
              : batch && !failure && notAddedText(batch)}
          </p>
          {failure && !adding && (
            <p ref={scrollIntoView} role="alert" className="text-sm text-destructive">
              {failure}
            </p>
          )}
          <AddFooter
            several={several}
            sendable={sendable.length}
            position={position}
            added={added}
            // The last file finishes either way, so there is nothing left to stop.
            canStop={!stopping && position < sendable.length}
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

type NameFieldProps = {
  name: string;
  error: string | undefined;
  onChange: (name: string) => void;
};

/** The name one file is kept under. */
function NameField({ name, error, onChange }: NameFieldProps) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="document-add-name">{t("documents.add.name")}</Label>
      <Input
        id="document-add-name"
        value={name}
        maxLength={255}
        aria-invalid={Boolean(error)}
        aria-describedby="document-add-name-error"
        onChange={(event) => onChange(event.target.value)}
      />
      <FieldError id="document-add-name-error" message={error} />
    </div>
  );
}

/** The sentence for a refusal, which says the company's documents when the add targets them. */
function refusalText(code: string, company: boolean): string {
  return code === "forbidden" && company
    ? t("documents.error.companyForbidden")
    : documentUploadErrorText(code);
}

/** Shows a failure at once: at the end of a long form the footer would cover it. */
function scrollIntoView(message: HTMLElement | null) {
  message?.scrollIntoView({ block: "center" });
}
