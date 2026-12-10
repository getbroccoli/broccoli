import { type MessageKey, t } from "@/i18n";

import { ChangeValues } from "./ChangeValues";
import type { LongChange, Summary } from "./historyLines";

type Props = {
  summary: Summary;
};

/** What a history line changed, as the sentence after its author. */
export function SummaryText({ summary }: Props) {
  switch (summary.kind) {
    case "changed":
      return summary.diff ? (
        <>
          {t("records.history.changed", { field: lower(summary.label) })}{" "}
          <span className="text-muted-foreground">· {lineCount(summary.diff)}</span>
        </>
      ) : (
        <>
          {t(changeVerb(summary), { field: lower(summary.label) })}{" "}
          <ChangeValues oldValue={summary.oldValue} newValue={summary.newValue} />
        </>
      );
    case "updatedMany":
      return (
        <>
          {t("records.history.updatedMany", { count: String(summary.labels.length) })}{" "}
          <span className="text-muted-foreground">{summary.labels.join(", ")}</span>
        </>
      );
    case "created":
      return (
        <>
          {summary.title
            ? t(
                summary.labels.length === 1
                  ? "records.history.createdOne"
                  : "records.history.created",
                {
                  title: summary.title,
                  count: String(summary.labels.length),
                },
              )
            : t("records.history.createdUntitled", { count: String(summary.labels.length) })}{" "}
          <span className="text-muted-foreground">{summary.labels.join(", ")}</span>
        </>
      );
    case "sentence":
      return <>{summary.text}</>;
    case "deleted":
      return (
        <>
          {summary.title
            ? t("records.history.deleted", { title: summary.title })
            : t("records.history.deletedUntitled")}
        </>
      );
  }
}

function changeVerb({ oldValue, newValue }: Extract<Summary, { kind: "changed" }>): MessageKey {
  if (newValue === null) return "records.history.cleared";
  return oldValue === null ? "records.history.set" : "records.history.changed";
}

/** "1 line changed" or "3 lines added", as a long change's line counts read. */
function lineCount({ kind, lines }: LongChange["diff"]): string {
  const count = String(lines);
  switch (kind) {
    case "added":
      return t(lines === 1 ? "records.history.lineAdded" : "records.history.linesAdded", { count });
    case "removed":
      return t(lines === 1 ? "records.history.lineRemoved" : "records.history.linesRemoved", {
        count,
      });
    case "changed":
      return t(lines === 1 ? "records.history.lineChanged" : "records.history.linesChanged", {
        count,
      });
  }
}

/** "Job title" as "job title", inside a sentence. */
function lower(label: string): string {
  return label.charAt(0).toLowerCase() + label.slice(1);
}
