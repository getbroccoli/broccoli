import { MarkdownField } from "@getbroccoli/web-sdk/markdown";
import { MAX_MARKDOWN_LENGTH } from "@getbroccoli/web-sdk/pages";

import type { ListField } from "../listField";

type Props = {
  id: string;
  field: ListField;
  value: unknown;
  disabled: boolean;
  onChange: (value: string) => void;
};

/** A Markdown field's text, which a viewer without access reads without editing. */
export function MarkdownInput({ id, field, value, disabled, onChange }: Props) {
  const editor = (
    <MarkdownField
      id={id}
      label={field.label}
      defaultValue={typeof value === "string" ? value : ""}
      maxLength={MAX_MARKDOWN_LENGTH}
      onChange={onChange}
    />
  );
  // The editor is a contenteditable surface, which only a disabled fieldset makes uneditable.
  return disabled ? <fieldset disabled>{editor}</fieldset> : editor;
}
