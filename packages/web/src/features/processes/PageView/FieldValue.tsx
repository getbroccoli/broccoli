import { Avatar } from "@broccoli/web-sdk/people";

import { LinkedTitle } from "./LinkedTitle";
import { type ListField, textValueOf } from "./listField";
import type { LinkedLabels } from "./useLinkedLabels";

export type { ListField } from "./listField";

type Props = { field: ListField; value: unknown; labels: LinkedLabels };

/** One value in a list cell, by its field's kind: a person's name and photo, a linked record's title, a choice's label. */
export function FieldValue({ field, value, labels }: Props) {
  // A record's values are JSON scalars; anything else shows nothing.
  if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
    return null;
  }
  const id = String(value);
  switch (field.kind) {
    case "PERSON": {
      const person = labels.people.get(id);
      return (
        person && (
          <span className="flex items-center gap-2">
            <Avatar
              url={person.avatarUrl}
              firstName={person.firstName}
              lastName={person.lastName}
              className="size-6"
            />
            <span className="truncate">{`${person.firstName} ${person.lastName}`}</span>
          </span>
        )
      );
    }
    case "LINK":
      return (
        field.to && (
          <LinkedTitle recordType={field.to} ids={labels.linkIds.get(field.name) ?? [id]} id={id} />
        )
      );
    case "DATE":
      return <span className="tabular-nums">{textValueOf(field, id)}</span>;
    case "CHOICE":
    case "BOOLEAN":
    case "NUMBER":
    case "TEXT":
    case "MARKDOWN":
      return textValueOf(field, id);
  }
}
