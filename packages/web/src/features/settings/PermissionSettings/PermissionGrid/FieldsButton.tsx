import { CaretDown, CaretUp } from "@phosphor-icons/react";
import { Button } from "@getbroccoli/web-sdk/ui";

type Props = {
  /** The row's fields in words, such as "View only" or "3 of 8 fields". */
  summary: string;
  /** What the button opens, for screen readers, because the summary alone does not say whose fields they are. */
  label: string;
  open: boolean;
  listId: string;
  disabled: boolean;
  onToggle: () => void;
};

/** The way into a row's field list: the row's summary and a caret that points at the list while it is open. */
export function FieldsButton({ summary, label, open, listId, disabled, onToggle }: Props) {
  const Caret = open ? CaretUp : CaretDown;
  return (
    <Button
      type="button"
      size="xs"
      variant="outline"
      disabled={disabled}
      aria-label={label}
      aria-expanded={open}
      aria-controls={listId}
      onClick={onToggle}
    >
      {summary}
      <Caret aria-hidden weight="bold" />
    </Button>
  );
}
