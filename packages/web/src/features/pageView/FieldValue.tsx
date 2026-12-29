import { formatMoneyValue } from "@getbroccoli/web-sdk/format";
import { Avatar } from "@getbroccoli/web-sdk/people";
import { companyToday } from "@getbroccoli/web-sdk/terms";
import { StatusPill } from "@getbroccoli/web-sdk/ui";

import type { LabelColour } from "@/__generated__/graphql";
import { ColouredTitle, LabelChips } from "@/features/labels";

import { LinkedTitle } from "./LinkedTitle";
import { hasMoneyAmount, moneyValueOf } from "./moneyValue";
import { CREATED_BY, type ListField, dateTimeOf, dateToneOf, textValueOf } from "./listField";
import { OptionIcon } from "./OptionIcon";
import { ToneLabel } from "./ToneLabel";
import { CreatedByValue, type RecordAuthor } from "./CreatedByValue";
import { titleHighlightOf } from "./titleHighlightOf";
import type { LinkedLabels } from "./useLinkedLabels";

type Props = {
  field: ListField;
  value: unknown;
  labels: LinkedLabels;
  /** Shows a choice as its label, without the pill, as a side column does. */
  plain?: boolean;
  /** Shows a date-time's exact instant; list cells show its date only. */
  variant?: "list" | "detail";
  /** The word search whose matches highlight in this title field. */
  highlight?: string;
  /** The record type's title field, the only field a word search highlights and a colour marks. */
  titleField?: string | null;
  /** The record's own colour, whose dot stands before its title. */
  colour?: LabelColour | null;
};

/**
 * One value in a list cell, by its field's kind: a person's name and photo, a linked record's
 * title, a choice's label, a choice with a tone as a pill.
 */
export function FieldValue({
  field,
  value,
  labels,
  plain,
  variant = "list",
  highlight,
  titleField,
  colour,
}: Props) {
  if (field === CREATED_BY) return <CreatedByValue author={value as RecordAuthor | null} />;
  if (field.kind === "MONEY") {
    const money = moneyValueOf(value);
    return hasMoneyAmount(money) && <span className="tabular-nums">{formatMoneyValue(money)}</span>;
  }
  if (field.kind === "LABELS") {
    return Array.isArray(value) && value.length > 0 && <LabelChips ids={value.map(String)} />;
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
  switch (field.kind) {
    case "PERSON":
      return personValue(id, labels);
    case "LINK":
      return (
        field.to && (
          <LinkedTitle recordType={field.to} ids={labels.linkIds.get(field.name) ?? [id]} id={id} />
        )
      );
    case "DATE": {
      const text = textValueOf(field, id);
      const tone = dateToneOf(field.pastTone, id, companyToday());
      return tone ? (
        <ToneLabel label={text} tone={tone} />
      ) : (
        <span className="tabular-nums">{text}</span>
      );
    }
    case "DATETIME": {
      const shown = dateTimeOf(id);
      if (!shown) return <span>{id}</span>;
      if (variant === "detail") return <time dateTime={id}>{shown.exact}</time>;
      return (
        <time dateTime={id} title={shown.exact} className="tabular-nums">
          {shown.date}
          <span className="sr-only">, {shown.exact}</span>
        </time>
      );
    }
    case "CHOICE": {
      const option = field.options.find(({ id: optionId }) => optionId === id);
      const label = option?.label ?? textValueOf(field, id);
      const detail = variant === "detail";
      const content = option?.icon ? (
        <span
          className={
            detail ? "flex min-w-0 items-start gap-1.5" : "flex min-w-0 items-center gap-1.5"
          }
        >
          <OptionIcon name={option.icon} />
          <span className={detail ? "min-w-0 wrap-anywhere" : "min-w-0 truncate"}>{label}</span>
        </span>
      ) : (
        label
      );
      // A pill is one line, kept level with its row whether or not it has an icon. A detail
      // overrides that so a long label wraps inside the card.
      return !plain && option?.tone ? (
        <StatusPill
          tone={option.tone}
          className={detail ? "max-w-full min-w-0 whitespace-normal wrap-anywhere" : "align-top"}
        >
          {content}
        </StatusPill>
      ) : (
        content
      );
    }
    case "BOOLEAN":
    case "NUMBER":
    case "MARKDOWN":
      return textValueOf(field, id);
    case "TEXT":
      if (field.name !== titleField) return textValueOf(field, id);
      return (
        <ColouredTitle colour={colour}>
          {highlight ? <HighlightedTitle title={id} search={highlight} /> : textValueOf(field, id)}
        </ColouredTitle>
      );
  }
}

/** A title with each matched word in a semantic mark. */
function HighlightedTitle({ title, search }: { title: string; search: string }) {
  return (
    <span>
      {titleHighlightOf(title, search).map((part, index) =>
        part.matched ? (
          <mark key={index} className="rounded-sm bg-brand-soft text-foreground">
            {part.text}
          </mark>
        ) : (
          part.text
        ),
      )}
    </span>
  );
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
