import { formatCalendarDate } from "@broccoli/web-sdk/format";
import { useQuery } from "@apollo/client/react";
import { Avatar } from "@broccoli/web-sdk/people";

import { RecordListLinkedTitlesDocument, type RecordListTypeQuery } from "@/__generated__/graphql";

import type { LinkedLabels } from "./useLinkedLabels";

/** A field of a record type as a list shows it. */
export type ListField = RecordListTypeQuery["recordTypes"][number]["fields"][number];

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
    case "CHOICE":
      return field.options.find((option) => option.id === id)?.label ?? id;
    case "DATE":
      return <span className="tabular-nums">{formatCalendarDate(id)}</span>;
    case "BOOLEAN":
    case "NUMBER":
    case "TEXT":
      return id;
  }
}

type LinkedTitleProps = { recordType: string; ids: string[]; id: string };

/**
 * A linked record's title, as the viewer may read it. The cells of a column ask for the same ids,
 * so Apollo reads them in one request per column.
 */
function LinkedTitle({ recordType, ids, id }: LinkedTitleProps) {
  const titles = useQuery(RecordListLinkedTitlesDocument, { variables: { recordType, ids } });
  return titles.data?.recordsByIds?.find((record) => record.id === id)?.title ?? null;
}
