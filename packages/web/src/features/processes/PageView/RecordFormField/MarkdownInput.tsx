import { MarkdownField } from "@getbroccoli/web-sdk/markdown";
import { MAX_MARKDOWN_LENGTH } from "@getbroccoli/web-sdk/pages";
import { useRecordAttachments } from "@getbroccoli/web-sdk/records";

import type { ListField } from "../listField";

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
  const { attachments, upload } = useRecordAttachments(
    attachmentRecord?.recordType ?? "",
    attachmentRecord?.recordId ?? "",
  );
  return (
    <fieldset className="min-w-0" disabled={disabled}>
      <MarkdownField
        id={id}
        label={field.label}
        hint={hint}
        defaultValue={typeof value === "string" ? value : ""}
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
