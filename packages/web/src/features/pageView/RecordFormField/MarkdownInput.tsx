import { MarkdownField } from "@getbroccoli/web-sdk/markdown";
import { MAX_MARKDOWN_LENGTH } from "@getbroccoli/web-sdk/pages";
import { useRecordAttachments } from "@getbroccoli/web-sdk/records";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { t } from "@/i18n";

import type { ListField } from "../listField";

type Props = {
  id: string;
  field: ListField;
  attachmentRecord?: { recordType: string; recordId: string; canUpload: boolean };
  value: unknown;
  /** The page action's refusal of this field's value, which the Markdown field shows and links. */
  error?: string;
  /** A line under the field's label saying what to put in it. */
  hint?: string;
  disabled: boolean;
  onChange: (value: string) => void;
  onImagePendingChange?: (pending: boolean) => void;
};

/** A Markdown field's text, which a viewer without access reads without editing. */
export function MarkdownInput({
  id,
  field,
  value,
  error,
  hint,
  disabled,
  onChange,
  onImagePendingChange,
  attachmentRecord,
}: Props) {
  const { recordType = "", recordId = "" } = attachmentRecord ?? {};
  const [imageIds, setImageIds] = useState<readonly string[]>();
  const {
    attachments,
    upload,
    error: previewError,
  } = useRecordAttachments(recordType, imageIds ? recordId : "", imageIds);
  const text = typeof value === "string" ? value : "";
  // The editor reads its text once, so a value it did not write itself starts a new editor. An
  // image on its way keeps the editor, which would drop it.
  const held = useRef(text);
  const [starts, setStarts] = useState(0);
  const [uploading, setUploading] = useState(false);
  useLayoutEffect(() => {
    if (uploading || text === held.current) return;
    held.current = text;
    setStarts((count) => count + 1);
  }, [text, uploading]);
  useEffect(() => {
    if (previewError && imageIds?.length) toast.error(t("processes.page.imagePreviewsFailed"));
  }, [previewError, imageIds]);
  return (
    <fieldset className="min-w-0" disabled={disabled}>
      <MarkdownField
        key={starts}
        id={id}
        label={field.label}
        hint={hint}
        defaultValue={text}
        maxLength={MAX_MARKDOWN_LENGTH}
        error={error}
        onChange={(next) => {
          held.current = next;
          onChange(next);
        }}
        attachments={attachments}
        onAttachmentImagesChange={setImageIds}
        onImage={attachmentRecord?.canUpload && !disabled ? upload : undefined}
        onImagePendingChange={(pending) => {
          setUploading(pending);
          onImagePendingChange?.(pending);
        }}
      />
    </fieldset>
  );
}
