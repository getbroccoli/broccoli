import { t } from "@/i18n";

import { countText } from "./countText";
import { ImportNotice } from "./ImportNotice";
import { MatchNote } from "./MatchNote";
import type { ImportFile, ImportMapping } from "./recordImportApi";

type Props = {
  file: ImportFile;
  mapping: ImportMapping;
  /** Each field a column may fill, with its label, in the type's order. */
  fields: readonly { name: string; label: string; kind?: string }[];
  /** The record type's singular label. */
  label: string;
  onMap: (column: number, field: string | null) => void;
};

/** Each column of the file with an example and the field it fills, which the person may change. */
export function ImportColumnsStep({ file, mapping, fields, label, onMap }: Props) {
  const fieldOf = (column: number) =>
    Object.entries(mapping).find(([, each]) => each === column)?.[0] ?? null;
  const imported = file.columns.filter((_, column) => fieldOf(column) !== null).length;
  return (
    <div className="flex flex-col gap-3">
      {file.mappedBy === "MAPPED_BY_HEADER_NAMES" && (
        <ImportNotice>{t("records.import.columns.aiOff")}</ImportNotice>
      )}
      <div className="overflow-hidden rounded-xl border border-border">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] tracking-wide text-muted-foreground uppercase">
              <tr className="border-b border-border whitespace-nowrap">
                <th scope="col" className={`px-4 py-3 font-medium ${FIRST_COLUMN}`}>
                  {t("records.import.columns.fileColumn")}
                </th>
                <th scope="col" className="px-4 py-3 font-medium max-md:hidden">
                  {t("records.import.columns.example")}
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  {t("records.import.columns.field", { label })}
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  {t("records.import.columns.match")}
                </th>
              </tr>
            </thead>
            <tbody>
              {file.columns.map(({ header, samples }, column) => {
                const field = fieldOf(column);
                const example = samples.find((sample) => sample.trim() !== "") ?? "";
                return (
                  <tr className="border-b border-border last:border-0" key={column}>
                    <td className={`px-4 py-2.5 font-medium ${FIRST_COLUMN}`}>
                      {header}
                      {/* Under its column on a phone, so the field picker beside it fits. */}
                      <span className="block max-w-28 truncate text-[13px] font-normal text-muted-foreground md:hidden">
                        {example}
                      </span>
                    </td>
                    <td className="max-w-48 truncate px-4 py-2.5 text-muted-foreground max-md:hidden">
                      {example}
                    </td>
                    <td className="px-4 py-2.5">
                      <select
                        aria-label={t("records.import.columns.field", { label: header })}
                        value={field ?? ""}
                        onChange={(event) => onMap(column, event.target.value || null)}
                        className="h-9 w-full min-w-40 rounded-lg border border-input bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        <option value="">{t("records.import.columns.skip")}</option>
                        {fields.map((each) => (
                          <option key={each.name} value={each.name}>
                            {each.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-2.5">
                      <MatchNote
                        file={file}
                        field={field}
                        column={column}
                        kind={fields.find(({ name }) => name === field)?.kind}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="border-t border-border px-4 py-2.5 text-[13px] text-muted-foreground">
          {countText(file.columns.length, "records.import.columns.count", {
            imported: String(imported),
          })}
        </p>
      </div>
    </div>
  );
}

/** Keeps the file column in view while a phone scrolls the table sideways. */
const FIRST_COLUMN =
  "max-md:sticky max-md:left-0 max-md:border-r max-md:border-border max-md:bg-background";
