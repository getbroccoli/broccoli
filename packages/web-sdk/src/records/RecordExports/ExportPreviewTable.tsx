import { useId } from "react";

import { t } from "../../copy";
import { cn } from "../../ui";
import { amountColumnsOf } from "./amountColumnsOf";
import { rowCountText } from "./exportText";
import { FramedTable } from "./FramedTable";
import type { ExportPreview } from "./useExportPreview";

type Props = { preview: ExportPreview };

/** The first rows of the file, with its missing values marked. */
export function ExportPreviewTable({ preview: { headers, rows, rowCount } }: Props) {
  const id = useId();
  const amounts = amountColumnsOf(rows);
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2 text-sm">
      <div className="flex items-baseline justify-between gap-4">
        <h3 id={id} className="font-medium">
          {t("exports.preview")}
        </h3>
        {rowCount > 0 && (
          <p className="text-[13px] text-muted-foreground">{rowCountText(rows.length, rowCount)}</p>
        )}
      </div>
      {rowCount === 0 ? (
        <p className="text-muted-foreground">{t("exports.nothing")}</p>
      ) : (
        <FramedTable headers={headers} rightAligned={amounts}>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((value, column) => (
                <td
                  key={column}
                  className={cn(
                    "whitespace-nowrap",
                    amounts.has(column) && "text-right tabular-nums",
                    value === null && "bg-amber-100 text-amber-950",
                  )}
                >
                  {value ?? t("exports.emptyCell")}
                </td>
              ))}
            </tr>
          ))}
        </FramedTable>
      )}
    </section>
  );
}
