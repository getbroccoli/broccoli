import { Panel } from "@xyflow/react";

import { t } from "@/i18n";

import { teamRowOverflows } from "./orgChartLayout";

type Props = {
  /** How many direct reports the focused person has beside them. */
  reportCount: number;
  /** The pane's width, which the row of reports may be wider than. */
  paneWidth: number;
};

/** Says on the phone that a focused person's row of reports needs a drag to see all of them. */
export function DragHint({ reportCount, paneWidth }: Props) {
  if (!teamRowOverflows(reportCount, paneWidth)) return null;
  return (
    <Panel position="bottom-right" className="sm:hidden">
      <p className="text-[11.5px] text-muted-foreground">
        {t("people.orgChart.dragHint", { count: String(reportCount) })}
      </p>
    </Panel>
  );
}
