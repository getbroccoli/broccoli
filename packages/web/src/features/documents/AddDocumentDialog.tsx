import { UploadSimple } from "@phosphor-icons/react";
import { type DragEvent, type FormEvent, useRef, useState } from "react";
import { toast } from "sonner";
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

import { type DocumentCategoryChoice, type DocumentSubject } from "./cache";
import { CategorySelect } from "./CategorySelect";
import { documentRefusalOf, documentUploadErrorText } from "./documentRefusal";
import { uploadDocument } from "./uploadDocument";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: DocumentSubject;
  categories: readonly DocumentCategoryChoice[];
  /** Runs once the route stored the document, so the section reads the list again. */
  onAdded: () => void;
};

/** The extensions an upload takes, as the server lists them. */
const ACCEPT = ".pdf,.png,.jpg,.jpeg,.heic,.docx,.xlsx,.txt";

/**
 * Asks for a file, its category and its name, which starts as the file's; the size and extension
 * are refused before sending, and the route's refusal shows under the field it names.
 */
export function AddDocumentDialog({ open, onOpenChange, employee, categories, onAdded }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [category, setCategory] = useState(categories[0]?.key ?? "");
  const [name, setName] = useState("");
  const [fileError, setFileError] = useState<string>();
  const [nameError, setNameError] = useState<string>();
  const [categoryError, setCategoryError] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const choose = (chosen: File) => {
    if (uploading) return;
    const refusal = documentRefusalOf(chosen);
    setFileError(refusal ? documentUploadErrorText(refusal) : undefined);
    if (refusal) {
      setFile(null);
      setName("");
      return;
    }
    setFile(chosen);
    setName(chosen.name);
  };

  const clear = () => {
    setFile(null);
    setCategory(categories[0]?.key ?? "");
    setName("");
    setFileError(undefined);
    setNameError(undefined);
    setCategoryError(undefined);
    setFailure(undefined);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!file || uploading) return;
    setUploading(true);
    try {
      const refused = await uploadDocument({ employee, category, name, file });
      if (!refused) {
        toast.success(t("documents.add.added"));
        onAdded();
        clear();
        onOpenChange(false);
        return;
      }
      const message = refusalText(refused.code, !employee);
      if (refused.field === "name") setNameError(message);
      else if (refused.field === "category") setCategoryError(message);
      else if (refused.field === "file") setFileError(message);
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
        if (uploading) return;
        clear();
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent size="m">
        <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t("documents.add.title")}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="document-file">{t("documents.add.file")}</Label>
            <input
              ref={input}
              id="document-file"
              disabled={uploading}
              type="file"
              accept={ACCEPT}
              className="sr-only"
              tabIndex={-1}
              aria-label={t("documents.add.choose")}
              onChange={(event) => {
                const chosen = event.target.files?.[0];
                event.target.value = "";
                if (chosen) choose(chosen);
              }}
            />
            <div
              aria-describedby="document-file-error"
              onDragOver={(event: DragEvent) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event: DragEvent) => {
                event.preventDefault();
                setDragging(false);
                const chosen = event.dataTransfer.files[0];
                if (chosen) choose(chosen);
              }}
              className={`flex flex-col items-center gap-2 rounded-xl border-[1.5px] border-dashed px-6 py-8 text-center transition-colors ${dragging && !uploading ? "border-brand bg-brand-soft/40" : "border-border bg-app-backdrop"}`}
            >
              <span className="flex size-10 items-center justify-center rounded-xl bg-card shadow-[0_1px_2px_rgba(33,30,23,0.06)] ring-1 ring-border">
                <UploadSimple size={20} aria-hidden />
              </span>
              <p className="text-sm font-medium">{file ? file.name : t("documents.add.drop")}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={uploading}
                onClick={() => input.current?.click()}
              >
                {t("documents.add.choose")}
              </Button>
              <p className="text-[13px] text-muted-foreground">{t("documents.add.hint")}</p>
            </div>
            <FieldError id="document-file-error" message={fileError} />
          </div>
          <div className="flex flex-col gap-2">
            <CategorySelect
              id="document-add-category"
              disabled={uploading}
              value={category}
              categories={categories}
              error={categoryError}
              onChange={setCategory}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="document-add-name">{t("documents.add.name")}</Label>
            <Input
              id="document-add-name"
              disabled={uploading}
              value={name}
              maxLength={255}
              aria-invalid={Boolean(nameError)}
              aria-describedby="document-add-name-error"
              onChange={(event) => setName(event.target.value)}
            />
            <FieldError id="document-add-name-error" message={nameError} />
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
