import { t } from "@/i18n";

import { matchOf } from "./matchOf";
import type { ImportFile } from "./recordImportApi";

type Props = { file: ImportFile; field: string | null; column: number };

/** How the column got its field: suggested by AI or by its name, chosen by the person, or none. */
export function MatchNote({ file, field, column }: Props) {
  const key = matchOf(file, field, column);
  const [text, dot] =
    key === "records.import.columns.none"
      ? ["text-muted-foreground", "bg-muted-foreground/40"]
      : key === "records.import.columns.chosen"
        ? ["", "bg-foreground"]
        : ["text-green-700", "bg-green-600"];
  return (
    <span className={`inline-flex items-center gap-2 text-[13px] whitespace-nowrap ${text}`}>
      <span aria-hidden className={`size-1.5 rounded-full ${dot}`} />
      {t(key)}
    </span>
  );
}
