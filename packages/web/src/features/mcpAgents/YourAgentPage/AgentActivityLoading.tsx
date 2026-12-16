import { t } from "@/i18n";

/** Three still placeholder rows while recent activity loads. */
export function AgentActivityLoading() {
  const rows = [
    ["w-[200px]", "w-[120px]"],
    ["w-[160px]", "w-[140px]"],
    ["w-[220px]", "w-[100px]"],
  ] as const;
  return (
    <div aria-busy="true" className="rounded-2xl border border-border">
      <span role="status" className="sr-only">
        {t("mcpAgents.activity.loading")}
      </span>
      <ol aria-hidden className="m-0 list-none p-0">
        {rows.map(([titleWidth, metaWidth], index) => (
          <li
            key={index}
            className="flex items-center gap-3 border-t border-border px-3 py-2.5 pl-4 first:border-t-0"
          >
            <span className="size-7 shrink-0 rounded-lg bg-muted" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <span className={`h-3 max-w-full rounded-md bg-muted ${titleWidth}`} />
              <span className={`h-2.5 max-w-full rounded-md bg-muted ${metaWidth}`} />
            </div>
            <span className="h-2.5 w-9 shrink-0 rounded-md bg-muted" />
          </li>
        ))}
      </ol>
    </div>
  );
}
