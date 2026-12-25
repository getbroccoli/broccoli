import type { HistoryCausesPart } from "@getbroccoli/web-sdk/records";
import { addDays, calendarDayOf, utcDay } from "@getbroccoli/web-sdk/format";

import type { RecordHistoryQuery } from "@/__generated__/graphql";
import { type MessageKey, t } from "@/i18n";
import { extensionPoint } from "@/lib/modules";
import { sentenceCase } from "@/lib/sentenceCase";

import type { RecordDescription } from "../recordDescription";
import { labelsSentenceOf } from "./labelsSentenceOf";
import { diffSummary, isLongChange } from "./textDiff";

/** A history line as the `RecordHistory` query reads it; `occurredAt` is an ISO instant in UTC. */
export type HistoryLine = RecordHistoryQuery["recordHistory"]["edges"][number]["node"];

type FieldChange = HistoryLine["changes"][number];

/** The part of a line's cause history reads: what kind it is, its key and words, and the process run behind it. */
type Cause = {
  kind: string;
  /** The stored key, such as a legacy kind the server's enum no longer has; absent from older servers. */
  key?: string;
  /** The words the module that declared the cause gave it; null for a cause without one. */
  label?: string | null;
  processRun?: {
    processName: string;
    outcome?: {
      label: string;
      /** When the run gave it, which the change it caused shares. */
      decidedAt: string;
      decidedBy?: { firstName: string; lastName: string } | null;
    } | null;
  } | null;
};

/** Lines in a page of history; the first page is the one a record's panel caches. */
export const HISTORY_PAGE_SIZE = 50;

/** What a history line says, before it is rendered. */
export type Summary =
  | {
      kind: "changed";
      label: string;
      oldValue: string | null;
      newValue: string | null;
      /** A long change of one field, which the row opens as a diff; short changes show the values. */
      diff?: LongChange["diff"];
      markdown?: boolean;
    }
  | { kind: "updatedMany"; labels: string[] }
  | { kind: "created"; title: string | null; labels: string[] }
  | { kind: "labels"; added: string[]; removed: string[] }
  | { kind: "sentence"; text: string }
  | { kind: "deleted"; title: string | null };

/** A change that reads better as a line diff, with the values it shows and their line counts. */
export type LongChange = {
  oldValue: string | null;
  newValue: string | null;
  diff: ReturnType<typeof diffSummary>;
  /** Whether the field holds Markdown, which its diff renders; other text shows as it is. */
  markdown: boolean;
};

/** Lines in their order, grouped by calendar day in `timeZone`: "Today", "Yesterday", "21 Oct". */
export function groupByDay<Line extends Pick<HistoryLine, "occurredAt">>(
  lines: Line[],
  now: Date,
  timeZone?: string,
): { label: string; lines: Line[] }[] {
  const today = calendarDayOf(now, timeZone);
  const yesterday = addDays(today, -1);
  const groups: { day: string; label: string; lines: Line[] }[] = [];
  for (const line of lines) {
    const day = calendarDayOf(new Date(line.occurredAt), timeZone);
    const last = groups.at(-1);
    if (last?.day === day) {
      last.lines.push(line);
      continue;
    }
    groups.push({ day, label: dayLabel(day, today, yesterday), lines: [line] });
  }
  return groups.map(({ label, lines }) => ({ label, lines }));
}

/**
 * The field history names by `key`; a custom field's change, keyed `fields.<id>`, also finds a
 * field the description lists under its bare id, as module pages do.
 */
function fieldOf(description: RecordDescription, key: string) {
  const byKey = (wanted: string) => description.fields.find((field) => field.key === wanted);
  return (
    byKey(key) ??
    (key.startsWith(CUSTOM_FIELD_KEY) ? byKey(key.slice(CUSTOM_FIELD_KEY.length)) : undefined)
  );
}

/** A field's label: the record type's, else a custom field's id, else the key in sentence case. */
export function fieldLabel(description: RecordDescription, key: string): string {
  const label = fieldOf(description, key)?.label;
  if (label) return label;
  return key.startsWith(CUSTOM_FIELD_KEY) ? key.slice(CUSTOM_FIELD_KEY.length) : sentenceCase(key);
}

/** "Job title" as "job title", inside a sentence; an acronym such as "VIN" stays as it is. */
export function labelInSentence(label: string): string {
  return /^[A-Z]{2}/.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1);
}

/** How history names a custom field's changes: this, then the field's id. */
const CUSTOM_FIELD_KEY = "fields.";

/** What a line changed, with field labels and values as the record type shows them. */
export function summaryOf(
  line: Pick<HistoryLine, "operation" | "occurredAt" | "changes"> & { cause: Cause },
  description: RecordDescription,
): Summary {
  const labelOf = (key: string) => fieldLabel(description, key);
  const fieldLabels = line.changes.map(({ field }) => labelOf(field));
  const titleChange = line.changes.find(({ field }) => field === description.titleField);
  switch (line.operation) {
    case "CREATED": {
      const createdAs = description.createdAs?.[line.cause.kind];
      return createdAs
        ? { kind: "sentence", text: t(createdAs, { title: titleChange?.newValue ?? "" }) }
        : { kind: "created", title: titleChange?.newValue ?? null, labels: fieldLabels };
    }
    case "DELETED":
      return { kind: "deleted", title: titleChange?.oldValue ?? null };
    case "UPDATED": {
      const labels = labelsSentenceOf(line.changes);
      if (labels) return { kind: "labels", ...labels };
      const lineSentence = description.lineAs?.(line.changes);
      if (lineSentence) return { kind: "sentence", text: lineSentence };
      if (line.changes.length !== 1) {
        return { kind: "updatedMany", labels: fieldLabels };
      }
      const [change] = line.changes as [FieldChange];
      const sentence = description.changedAs?.(
        change,
        calendarDayOf(new Date(line.occurredAt), "Europe/London"),
      );
      if (sentence) {
        return { kind: "sentence", text: sentence };
      }
      const long = longChangeOf(change, description);
      if (long) {
        return {
          kind: "changed",
          label: labelOf(change.field),
          oldValue: long.oldValue,
          newValue: long.newValue,
          diff: long.diff,
          markdown: long.markdown,
        };
      }
      return { kind: "changed", label: labelOf(change.field), ...shownValues(change, description) };
    }
  }
}

/**
 * A change that reads better as a line diff, with the values it shows and its line counts; null for
 * a short change, and for a hidden one, whose values stay as they read today.
 */
export function longChangeOf(
  change: FieldChange,
  description: RecordDescription,
): LongChange | null {
  if (change.oldHidden || change.newHidden) return null;
  const markdown = fieldOf(description, change.field)?.markdown ?? false;
  const values = shownValues(change, description);
  if (!isLongChange(values.oldValue, values.newValue, markdown)) return null;
  return { ...values, diff: diffSummary(values.oldValue, values.newValue), markdown };
}

/**
 * A change's values as the record type shows them: "Hidden" for a record the reader may not read,
 * else the label stored with an id, else the value formatted.
 */
export function shownValues(
  { field, oldValue, newValue, oldLabel, newLabel, oldHidden, newHidden }: FieldChange,
  description: RecordDescription,
): { oldValue: string | null; newValue: string | null } {
  const format = fieldOf(description, field)?.format ?? ((value: string) => value);
  const shown = (hidden: boolean, label: string | null | undefined, value: string | null) =>
    hidden ? t("records.history.hidden") : (label ?? (value === null ? null : format(value)));
  return {
    oldValue: shown(oldHidden, oldLabel, oldValue),
    newValue: shown(newHidden, newLabel, newValue),
  };
}

/** Why a change happened, in words; null for a direct edit, the usual case. */
export function causeLabel(cause: Cause): string | null {
  if (cause.kind === "EDITED_DIRECTLY") return null;
  // The words the module that declared the cause gave it come before any the web knows itself.
  if (cause.label) return cause.label;
  if (cause.kind === "PROCESS_RUN" && cause.processRun) return cause.processRun.processName;
  // A legacy key names the cause an older server's enum has no value for, and an older web map knows it.
  const key = cause.key ?? cause.kind;
  const known = KNOWN_CAUSES[key];
  if (known) return t(known);
  const fromModule = historyCauses.allParts().find((causes) => Object.hasOwn(causes, key));
  if (fromModule) return fromModule[key]!;
  if (cause.kind === UNKNOWN_CAUSE) return t("records.history.cause.changed");
  return sentenceCase(key);
}

/** The kind the server gives a cause it has no enum value for. */
const UNKNOWN_CAUSE = "UNKNOWN";

/** A decision a history line shows: who gave it and the outcome its run gave; null when none was given. */
export type Decision = {
  /** Null once the person who decided is removed. */
  decidedBy: string | null;
  label: string;
};

/**
 * The decision a history line shows: who gave it and the outcome its run gave; null unless this
 * line is the change the outcome caused, which is the one written when it was given.
 */
export function decisionOf(line: { occurredAt: string; cause: Cause }): Decision | null {
  const outcome = line.cause.processRun?.outcome;
  // The run's other changes, such as the task it created, were written before its outcome was given.
  if (!outcome || outcome.decidedAt !== line.occurredAt) return null;
  return {
    decidedBy: outcome.decidedBy ? nameOf(outcome.decidedBy) : null,
    label: outcome.label,
  };
}

/** Whether a person made the change, in the browser or through their connected agent. */
export function isPersonAuthor(author: HistoryLine["author"]): boolean {
  return author.kind === "SIGNED_IN_USER" || author.kind === "CONNECTED_AGENT";
}

/** The initials a line's avatar shows: up to two of the author's own name, else of their email. */
export function authorInitials(author: HistoryLine["author"], readerId: string): string {
  if (!isPersonAuthor(author)) return authorName(author, readerId).charAt(0);
  const own = initialsOfName(author.name ?? author.email ?? "");
  return own || authorName(author, readerId).slice(0, 2).toUpperCase();
}

/** Up to two initials of a name, such as "AL" for "Avery Lee". */
export function initialsOfName(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  return words.length > 1
    ? `${words[0]![0]}${words.at(-1)![0]}`.toUpperCase()
    : (words[0] ?? "").slice(0, 2).toUpperCase();
}

/** How modules' causes of history lines read, by cause, whether the build runs them or not. */
export const historyCauses = extensionPoint<HistoryCausesPart>("history causes");

/** Who made a change, in words: "You" for the reader's own changes. */
export function authorName(author: HistoryLine["author"], readerId: string): string {
  switch (author.kind) {
    case "SIGNED_IN_USER":
      if (author.userId === readerId) return t("records.history.author.you");
      return author.name ?? author.email ?? t("records.history.author.someone");
    case "CONNECTED_AGENT":
      if (author.userId === readerId) return t("records.history.author.youViaAgent");
      return t("records.history.author.viaAgent", {
        name: author.name ?? author.email ?? t("records.history.author.someone"),
      });
    case "BROCCOLI_ITSELF":
      return t("records.history.author.broccoli");
    case "SETUP_HOLDER":
      return t("records.history.author.setup");
    case "EXTERNAL_AGENT":
      return t("records.history.author.agent");
    case "PUBLIC_VISITOR":
      return t("records.history.author.publicVisitor");
  }
}

const KNOWN_CAUSES: Partial<Record<string, MessageKey>> = {
  ADDED_FROM_IMPORT: "records.history.cause.import",
  ADDED_AS_OWNER_AT_SETUP: "records.history.cause.ownerAtSetup",
  ADDED_WITH_DEMO: "records.history.cause.demo",
  INVITE_SENT: "records.history.cause.inviteSent",
  INVITE_CANCELLED: "records.history.cause.inviteCancelled",
  INVITE_ACCEPTED: "records.history.cause.inviteAccepted",
};

function dayLabel(day: string, today: string, yesterday: string): string {
  if (day === today) return t("records.history.today");
  if (day === yesterday) return t("records.history.yesterday");
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: day.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
    timeZone: "UTC",
  }).format(utcDay(day));
}

function nameOf({ firstName, lastName }: { firstName: string; lastName: string }): string {
  return `${firstName} ${lastName}`;
}
