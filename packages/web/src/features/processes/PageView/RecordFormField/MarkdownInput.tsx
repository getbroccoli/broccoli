import { MarkdownField } from "@getbroccoli/web-sdk/markdown";
import { MAX_MARKDOWN_LENGTH } from "@getbroccoli/web-sdk/pages";
import { useRecordAttachments } from "@getbroccoli/web-sdk/records";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { t } from "@/i18n";

import type { ListField } from "../listField";
import { hasUnloadedMarkdownImages } from "./hasUnloadedMarkdownImages";

type Props = {
  id: string;
  field: ListField;
  attachmentRecord?: { recordType: string; recordId: string };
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
  const { attachments, upload, loading, hasMore, loadMore } = useRecordAttachments(
    recordType,
    recordId,
  );
  const text = typeof value === "string" ? value : "";
  const lastPage = useRef<string>(undefined);
  useEffect(() => {
    if (!hasMore || loading || !hasUnloadedMarkdownImages(text, attachments)) return;
    const page = JSON.stringify([recordType, recordId, attachments.length]);
    if (lastPage.current === page) return;
    lastPage.current = page;
    void loadMore().catch(() => toast.error(t("processes.page.imagePreviewsFailed")));
  }, [attachments, hasMore, loading, loadMore, recordId, recordType, text]);
  return (
    <fieldset className="min-w-0" disabled={disabled}>
      <MarkdownField
        id={id}
        label={field.label}
        hint={hint}
        defaultValue={text}
        maxLength={MAX_MARKDOWN_LENGTH}
        error={error}
        onChange={onChange}
        attachments={attachments}
        onImage={upload}
        onImagePendingChange={onImagePendingChange}
      />
    </fieldset>
  );
}
