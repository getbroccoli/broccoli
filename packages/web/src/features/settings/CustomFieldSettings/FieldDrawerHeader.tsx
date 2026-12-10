import {
  CalendarBlank,
  Hash,
  ListBullets,
  Rows,
  TextT,
  ToggleLeft,
  User,
  X,
} from "@phosphor-icons/react";
import { Button, SheetTitle } from "@getbroccoli/web-sdk/ui";

type Props = {
  type: string;
  title: string;
  subline: string | null;
  closeLabel: string;
  onClose: () => void;
};

/** A field drawer's header: its type icon, name, sub-line and close button. */
export function FieldDrawerHeader({ type, title, subline, closeLabel, onClose }: Props) {
  return (
    <header className="flex items-center gap-4 border-b border-border px-6 py-5">
      <span
        aria-hidden
        className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
      >
        <TypeIcon type={type} />
      </span>
      <div className="min-w-0 flex-1">
        <SheetTitle className="truncate">{title}</SheetTitle>
        {subline && <p className="truncate text-[13px] text-muted-foreground">{subline}</p>}
      </div>
      <Button type="button" variant="ghost" size="icon" aria-label={closeLabel} onClick={onClose}>
        <X />
      </Button>
    </header>
  );
}

/** The field type's icon, a cube for a module's field. */
function TypeIcon({ type }: { type: string }) {
  switch (type.toUpperCase()) {
    case "TEXT":
      return <TextT size={20} />;
    case "NUMBER":
      return <Hash size={20} />;
    case "DATE":
      return <CalendarBlank size={20} />;
    case "BOOLEAN":
      return <ToggleLeft size={20} />;
    case "CHOICE":
      return <ListBullets size={20} />;
    case "PERSON":
      return <User size={20} />;
    default:
      return <Rows size={20} />;
  }
}
