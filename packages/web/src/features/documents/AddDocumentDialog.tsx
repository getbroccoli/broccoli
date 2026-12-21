import { UploadSimple, X } from "@phosphor-icons/react";
import { type FormEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { byteSizeText } from "@getbroccoli/web-sdk/format";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FieldError,
  Input,
  Label,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";
import { useFileDrop } from "@/lib/useFileDrop";

import { type DocumentCategorySection, type DocumentSubject } from "./cache";
import { DocumentFileIcon } from "./DocumentFileIcon";
import { documentRefusalOf, documentUploadErrorText } from "./documentRefusal";
import { type DocumentPlace, placeKey, placeOptions, startPlaceKey } from "./folderTree";
import { PlaceSelect } from "./PlacePicker";
import { uploadDocument } from "./uploadDocument";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: DocumentSubject;
  /** The categories the viewer may add to, with their folders. */
  sections: readonly DocumentCategorySection[];
  /** The place the section is open on, which the Folder field starts on when it is offered. */
  place: DocumentPlace;
  /** Runs once the route stored the document, so the section reads the list again. */
  onAdded: () => void;
};

/** The extensions an upload takes, as the server lists them. */
const ACCEPT = ".pdf,.png,.jpg,.jpeg,.heic,.docx,.xlsx,.txt";

/**
 * Asks for a file, its category or folder and its name, which starts as the file's; the size and extension
 * are refused before sending, and the route's refusal shows under the field it names.
 */
export function AddDocumentDialog({
  open,
  onOpenChange,
  employee,
  sections,
  place,
  onAdded,
}: Props) {
  const options = placeOptions(sections);
  const startKey = startPlaceKey(options, place);
  const [file, setFile] = useState<File | null>(null);
  // The refused file stays on screen by name, so the user sees which one failed.
  const [refusedName, setRefusedName] = useState<string>();
  const [chosenKey, setChosenKey] = useState<string>();
  const target = options.find((option) => placeKey(option) === (chosenKey ?? startKey));
  const [name, setName] = useState("");
  const [fileError, setFileError] = useState<string>();
  const [nameError, setNameError] = useState<string>();
  const [categoryError, setCategoryError] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [uploading, setUploading] = useState(false);

  const choose = (chosen: File) => {
    const refusal = documentRefusalOf(chosen);
    setFileError(refusal ? documentUploadErrorText(refusal) : undefined);
    setRefusedName(refusal ? chosen.name : undefined);
    if (refusal) {
      setFile(null);
      setName("");
      return;
    }
    setFile(chosen);
    setName(chosen.name);
  };

  const removeFile = () => {
    setFile(null);
    setRefusedName(undefined);
    setFileError(undefined);
    setName("");
  };

  const clear = () => {
    removeFile();
    setChosenKey(undefined);
    setNameError(undefined);
    setCategoryError(undefined);
    setFailure(undefined);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!file || !target || uploading) return;
    setUploading(true);
    try {
      const { category, folderId } = target;
      const refused = await uploadDocument({ employee, category, folderId, name, file });
      if (!refused) {
        toast.success(t("documents.add.added"));
        onAdded();
        clear();
        onOpenChange(false);
        return;
      }
      const message = refusalText(refused.code, !employee);
      if (refused.field === "name") setNameError(message);
      else if (refused.field === "category" || refused.field === "folderId") {
        setCategoryError(message);
      } else if (refused.field === "file") setFileError(message);
      else setFailure(message);
    } catch {
      setFailure(t("documents.error.uploadFailed"));
    } finally {
      setUploading(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        clear();
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent size="m">
        <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t("documents.add.title")}</DialogTitle>
          </DialogHeader>
          <FileField
            file={file}
            refusedName={refusedName}
            error={fileError}
            disabled={uploading}
            onChoose={choose}
            onRemove={removeFile}
          />
          <div className="flex flex-col gap-2">
            <PlaceSelect
              id="document-add-folder"
              options={options}
              value={target ? placeKey(target) : ""}
              error={categoryError}
              onChange={(option) => setChosenKey(placeKey(option))}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="document-add-name">{t("documents.add.name")}</Label>
            <Input
              id="document-add-name"
              value={name}
              maxLength={255}
              aria-invalid={Boolean(nameError)}
              aria-describedby="document-add-name-error"
              onChange={(event) => setName(event.target.value)}
            />
            <FieldError id="document-add-name-error" message={nameError} />
            {employee && (
              <p className="text-[13px] text-muted-foreground">
                {t("documents.add.for", { name: `${employee.firstName} ${employee.lastName}` })}
              </p>
            )}
          </div>
          {failure && (
            <p role="alert" className="text-sm text-destructive">
              {failure}
            </p>
          )}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="ghost" disabled={uploading} />}>
              {t("documents.add.cancel")}
            </DialogClose>
            <Button type="submit" disabled={!file || uploading}>
              {t("documents.add.submit")}
            </Button>
          </DialogFooter>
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

/** The chosen file as a compact card with its size and a button that removes it; a refused file shows its reason in red. */
function FileCard({
  name,
  mimeType,
  sizeBytes,
  error,
  disabled,
  onRemove,
}: {
  name: string;
  mimeType: string;
  sizeBytes?: number;
  error?: string;
  disabled: boolean;
  onRemove: () => void;
}) {
  return (
    <div
      className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${error ? "border-destructive/40 bg-destructive/5" : "border-border bg-card"}`}
    >
      <DocumentFileIcon mimeType={mimeType} size={20} />
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm font-medium ${error ? "text-destructive" : ""}`}>{name}</p>
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : (
          sizeBytes !== undefined && (
            <p className="text-xs text-muted-foreground">{byteSizeText(sizeBytes)}</p>
          )
        )}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        disabled={disabled}
        aria-label={t("documents.add.remove")}
        onClick={onRemove}
      >
        <X />
      </Button>
    </div>
  );
}

/** The File field: a dropzone with a Choose button, or once a file is picked (or refused) a card for it. */
function FileField({
  file,
  refusedName,
  error,
  disabled,
  onChoose,
  onRemove,
}: {
  file: File | null;
  refusedName: string | undefined;
  error: string | undefined;
  disabled: boolean;
  onChoose: (file: File) => void;
  onRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const { dragging, dropHandlers } = useFileDrop(onChoose);
  // The whole field takes a drop, so a file dropped on the card replaces the chosen one.
  return (
    <div className="flex flex-col gap-2" {...dropHandlers}>
      <Label htmlFor="document-file">{t("documents.add.file")}</Label>
      <input
        ref={input}
        id="document-file"
        type="file"
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-label={t("documents.add.choose")}
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          event.target.value = "";
          if (chosen) onChoose(chosen);
        }}
      />
      {file || refusedName ? (
        <FileCard
          name={file?.name ?? refusedName ?? ""}
          mimeType={file?.type ?? ""}
          sizeBytes={file?.size}
          error={error}
          disabled={disabled}
          onRemove={onRemove}
        />
      ) : (
        <div
          aria-describedby="document-file-error"
          className={`flex flex-col items-center gap-2 rounded-xl border-[1.5px] border-dashed px-6 py-8 text-center transition-colors ${dragging ? "border-brand bg-brand-soft/40" : "border-border bg-app-backdrop"}`}
        >
          <span className="flex size-10 items-center justify-center rounded-xl bg-card shadow-[0_1px_2px_rgba(33,30,23,0.06)] ring-1 ring-border">
            <UploadSimple size={20} aria-hidden />
          </span>
          <p className="text-sm font-medium">{t("documents.add.drop")}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => input.current?.click()}
          >
            {t("documents.add.choose")}
          </Button>
          <p className="text-[13px] text-muted-foreground">{t("documents.add.hint")}</p>
        </div>
      )}
      {!file && !refusedName && <FieldError id="document-file-error" message={error} />}
    </div>
  );
}
