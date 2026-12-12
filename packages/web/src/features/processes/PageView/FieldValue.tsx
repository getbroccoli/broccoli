import { Avatar } from "@getbroccoli/web-sdk/people";
import { companyToday } from "@getbroccoli/web-sdk/terms";
import { StatusPill } from "@getbroccoli/web-sdk/ui";

import { LabelChips } from "@/features/labels";

import { LinkedTitle } from "./LinkedTitle";
import { CREATED_BY, type ListField, textValueOf } from "./listField";
import { CreatedByValue, type RecordAuthor } from "./CreatedByValue";
import type { LinkedLabels } from "./useLinkedLabels";

type Props = {
  field: ListField;
  value: unknown;
  labels: LinkedLabels;
  /** Shows a choice as its label, without the pill, as a side column does. */
  plain?: boolean;
};

/**
 * One value in a list cell, by its field's kind: a person's name and photo, a linked record's
 * title, a choice's label, a choice with a tone as a pill.
 */
export function FieldValue({ field, value, labels, plain }: Props) {
  if (field === CREATED_BY) return <CreatedByValue author={value as RecordAuthor | null} />;
  if (field.kind === "LABELS") {
    const chips = Array.isArray(value)
      ? value.flatMap((id) => labels.labels.get(String(id)) ?? [])
      : [];
    return chips.length > 0 && <LabelChips labels={chips} />;
  }
  if (field.kind === "PEOPLE") {
    const ids = Array.isArray(value) ? value.map(String) : [];
    return (
      ids.length > 0 && (
        <span className="flex flex-wrap items-center gap-2">
          {ids.map((id) => personValue(id, labels))}
        </span>
      )
    );
  }
  // A record's values are JSON scalars; anything else shows nothing.
  if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
    return null;
  }
  const id = String(value);
  const today = companyToday();
  switch (field.kind) {
    case "PERSON":
      return personValue(id, labels);
    case "LINK":
      return (
        field.to && (
          <LinkedTitle recordType={field.to} ids={labels.linkIds.get(field.name) ?? [id]} id={id} />
        )
      );
    case "DATE":
      return <span className="tabular-nums">{textValueOf(field, id, today)}</span>;
    case "CHOICE": {
      const option = field.options.find(({ id: optionId }) => optionId === id);
      return !plain && option?.tone ? (
        <StatusPill tone={option.tone}>{option.label}</StatusPill>
      ) : (
        textValueOf(field, id, today)
      );
    }
    case "BOOLEAN":
    case "NUMBER":
    case "TEXT":
    case "MARKDOWN":
      return textValueOf(field, id, today);
  }
}

/** A person's photo and name, or nothing while their name is unknown. */
function personValue(id: string, labels: LinkedLabels) {
  const person = labels.people.get(id);
  return (
    person && (
      <span key={id} className="flex items-center gap-2">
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
