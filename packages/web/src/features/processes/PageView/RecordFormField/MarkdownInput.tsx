import { MarkdownField } from "@getbroccoli/web-sdk/markdown";
import { MAX_MARKDOWN_LENGTH } from "@getbroccoli/web-sdk/pages";

import type { ListField } from "../listField";

type Props = {
  id: string;
  field: ListField;
  value: unknown;
  /** The page action's refusal of this field's value, which the Markdown field shows and links. */
  error?: string;
  /** A line under the field's label saying what to put in it. */
  hint?: string;
  disabled: boolean;
  onChange: (value: string) => void;
};

/** A Markdown field's text, which a viewer without access reads without editing. */
export function MarkdownInput({ id, field, value, error, hint, disabled, onChange }: Props) {
  const editor = (
    <MarkdownField
      id={id}
      label={field.label}
      hint={hint}
      defaultValue={typeof value === "string" ? value : ""}
      maxLength={MAX_MARKDOWN_LENGTH}
      error={error}
      onChange={onChange}
    />
  );
  // The editor is a contenteditable surface, which only a disabled fieldset makes uneditable.
  return disabled ? <fieldset disabled>{editor}</fieldset> : editor;
}
