import { useState } from "react";
import { Markdown } from "@getbroccoli/web-sdk/markdown";
import { Button, cn } from "@getbroccoli/web-sdk/ui";

import { type MessageKey, t } from "@/i18n";

import { type DiffRow, diffRows } from "./textDiff";

type Props = {
  oldValue: string | null;
  newValue: string | null;
  /** Whether a line renders as Markdown; other text shows as it is, with no links. */
  markdown: boolean;
};

/**
 * A change as lines, removed before added within each change and long unchanged runs folded; each
 * line of a Markdown field renders as Markdown, so a link reads as its text and a heading as a
 * heading.
 */
export function TextDiff({ oldValue, newValue, markdown }: Props) {
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());
  const rows = shownRows(diffRows(oldValue, newValue), expanded);

  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-border">
      {rows.map((row, index) =>
        row.kind === "folded" ? (
          <Button
            key={index}
            variant="ghost"
            size="xs"
            className="justify-start text-muted-foreground"
            onClick={() => setExpanded((current) => new Set(current).add(row.index))}
          >
            {t("records.history.foldedLines", { count: String(row.lines.length) })}
          </Button>
        ) : (
          <div key={index} className={cn("flex gap-2 px-2", TINTS[row.kind])}>
            <span aria-hidden className="w-3 shrink-0 text-muted-foreground select-none">
              {GUTTERS[row.kind]}
            </span>
            <div className="min-w-0 max-w-[70ch] break-words max-sm:max-w-none">
              {row.kind !== "same" && <span className="sr-only">{t(ANNOUNCEMENTS[row.kind])}</span>}
              {markdown ? (
                <Markdown text={row.text} />
              ) : (
                <p className="whitespace-pre-wrap break-words">{row.text}</p>
              )}
            </div>
          </div>
        ),
      )}
    </div>
  );
}

/** One row as the diff shows it: a line of the change, or an unopened fold of unchanged lines. */
type ShownRow =
  | { kind: "added" | "removed" | "same"; text: string }
  | { kind: "folded"; index: number; lines: string[] };

/** The rows, with an expanded fold's unchanged lines in its place. */
function shownRows(rows: DiffRow[], expanded: ReadonlySet<number>): ShownRow[] {
  return rows.flatMap((row, index) => {
    if (row.kind !== "folded") return [row];
    if (expanded.has(index)) return row.lines.map((text): ShownRow => ({ kind: "same", text }));
    return [{ kind: "folded", index, lines: row.lines }];
  });
}

const TINTS = { added: "bg-green-500/10", removed: "bg-destructive/10", same: "" } as const;

/** Each line's sign, a space where unchanged, so the text of every line starts at the same place. */
const GUTTERS = { added: "+", removed: "−", same: " " } as const;

/** What a screen reader hears before a changed line, since the gutter's sign is hidden from it. */
const ANNOUNCEMENTS = {
  added: "records.history.addedLine",
  removed: "records.history.removedLine",
} as const satisfies Record<string, MessageKey>;
