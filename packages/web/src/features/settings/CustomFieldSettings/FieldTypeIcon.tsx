import {
  CalendarBlank,
  Hash,
  ListBullets,
  Rows,
  TextT,
  ToggleLeft,
  User,
} from "@phosphor-icons/react";

/** The field type's icon, a cube for a module's field. */
export function FieldTypeIcon({ type }: { type: string }) {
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
