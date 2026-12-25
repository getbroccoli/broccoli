import { Fragment, useState } from "react";
import { Input, StatusPill, Tabs, TabsList, TabsTab } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { countText } from "./countText";
import { ImportNotice } from "./ImportNotice";
import { importProblemText } from "./importProblemText";
import type {
  ImportFile,
  ImportMapping,
  ImportRowReview,
  NewLinkedRecord,
} from "./recordImportApi";

type Props = {
  file: ImportFile;
  mapping: ImportMapping;
  reviews: readonly ImportRowReview[];
  /** The linked records creating adds first, each once. */
  newRecords: readonly NewLinkedRecord[];
  /** Each field a column may fill, with its label, in the type's order. */
  fields: readonly { name: string; label: string }[];
  /** How many records the create made, once it left some rows; null before creating. */
  created: number | null;
};

/** Every row with the cells it imports and its problems, all of them or only those with problems. */
export function ImportReviewStep({ file, mapping, reviews, newRecords, fields, created }: Props) {
  const [only, setOnly] = useState<"all" | "problems">("all");
  const [filter, setFilter] = useState("");
  const shown = fields.filter(({ name }) => mapping[name] !== undefined);
  const labels = Object.fromEntries(fields.map(({ name, label }) => [name, label]));
  const cellsOf = (row: number) =>
    shown.map(({ name }) => file.rows[row - 2]?.[mapping[name]!] ?? "");
  const withProblems = reviews.filter(({ problems }) => problems.length > 0);
  const needle = filter.trim().toLowerCase();
  const rows = (only === "problems" ? withProblems : reviews).filter(
    ({ row }) => !needle || cellsOf(row).some((cell) => cell.toLowerCase().includes(needle)),
  );
  const newByField = [...Map.groupBy(newRecords, ({ field }) => field)];
  return (
    <div className="flex flex-col gap-4">
      {newByField.length > 0 && (
        <ImportNotice>
          <span className="min-w-0">
            {newByField.map(([field, records]) => (
              <span key={field} className="block">
                {t("records.import.review.newRecords", {
                  lowerField: (labels[field] ?? field).toLowerCase(),
                })}{" "}
                {records.map(({ title }, index) => (
                  <Fragment key={title}>
                    {index > 0 && ", "}
                    {/* Cut like the table's cells, so one long title can't stretch the notice. */}
                    <span className="inline-block max-w-56 truncate align-bottom">{title}</span>
                  </Fragment>
                ))}
              </span>
            ))}
          </span>
        </ImportNotice>
      )}
      {created !== null && withProblems.length > 0 && (
        <ImportNotice>
          {t(
            withProblems.some(({ problems }) =>
              problems.some(({ code }) => code === "CUSTOM_FIELDS_NOT_SAVED"),
            )
              ? "records.import.review.fieldsNotSaved"
              : "records.import.review.notCreated",
            { count: String(created) },
          )}
        </ImportNotice>
      )}
      <div className="overflow-hidden rounded-xl border border-border">
        <div className="flex flex-wrap items-center gap-3 border-b border-border px-3 py-2.5">
          <Tabs value={only} onValueChange={(value) => setOnly(value as typeof only)}>
            <TabsList aria-label={t("records.import.review.title")} variant="segmented">
              <TabsTab value="all" variant="segmented">
                {t("records.import.review.all", { count: String(reviews.length) })}
              </TabsTab>
              <TabsTab value="problems" variant="segmented">
                {t("records.import.review.problems", { count: String(withProblems.length) })}
              </TabsTab>
            </TabsList>
          </Tabs>
          <Input
            type="search"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder={t("records.import.review.filter")}
            aria-label={t("records.import.review.filter")}
            className="h-8 max-w-64"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] tracking-wide text-muted-foreground uppercase">
              <tr className="border-b border-border whitespace-nowrap">
                <th scope="col" className="px-4 py-3 font-medium w-14">
                  {t("records.import.review.row")}
                </th>
                {shown.map(({ name, label }) => (
                  <th scope="col" className="px-4 py-3 font-medium" key={name}>
                    {label}
                  </th>
                ))}
                <th scope="col" className={`px-4 py-3 font-medium ${CHECK_IN_VIEW}`}>
                  {t("records.import.review.check")}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ row, problems }) => (
                <tr className="border-b border-border last:border-0" key={row}>
                  <td className="px-4 py-2.5 text-muted-foreground tabular-nums">{row}</td>
                  {cellsOf(row).map((cell, index) => (
                    <td key={shown[index]!.name} className="max-w-56 truncate px-4 py-2.5">
                      {cell}
                    </td>
                  ))}
                  <td className={`px-4 py-2.5 ${CHECK_IN_VIEW}`}>
                    <span className="flex flex-wrap gap-1.5">
                      {problems.length === 0 ? (
                        <StatusPill tone="POSITIVE">{t("records.import.review.ready")}</StatusPill>
                      ) : (
                        problems.map((problem, index) => (
                          <StatusPill
                            key={index}
                            tone="NEGATIVE"
                            className="max-sm:rounded-md max-sm:whitespace-normal"
                          >
                            {importProblemText(problem, labels)}
                          </StatusPill>
                        ))
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="border-t border-border px-4 py-2.5 text-[13px] text-muted-foreground">
          {rows.length === 0
            ? t("records.import.review.none")
            : countText(rows.length, "records.import.review.count")}
        </p>
      </div>
      {created === null && withProblems.length > 0 && (
        <ImportNotice>{t("records.import.review.hint")}</ImportNotice>
      )}
    </div>
  );
}

// A wide file scrolls the row's values under the check, so why a row is skipped stays in view.
// On a phone it is narrow and its problems wrap, so the row's number and first value show beside it.
const CHECK_IN_VIEW =
  "sticky right-0 bg-background shadow-[inset_1px_0_0_var(--color-border)] max-sm:min-w-48 max-sm:max-w-48";
