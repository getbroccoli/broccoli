import { Background, Controls, ReactFlow, type Edge, type NodeTypes } from "@xyflow/react";
import { useMemo } from "react";

import { t } from "@/i18n";

import { OrgChartCard, type OrgChartCardNode } from "./OrgChartCard";
import { layoutOrgChart } from "./orgChartLayout";
import { visibleIds, type OrgTree } from "./orgChartTree";
import type { OrgChartPerson } from "./useOrgChartPeople";
import "@xyflow/react/dist/style.css";

type Props = {
  tree: OrgTree;
  peopleById: ReadonlyMap<string, OrgChartPerson>;
  openIds: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onFollow: (id: string) => void;
};

const NODE_TYPES = { orgChartCard: OrgChartCard } satisfies NodeTypes;

/** Fit shows a team of 16 direct reports at 390 px, where React Flow's 0.5 default minimum is too high. */
const MIN_ZOOM = 0.05;

/** The chart's canvas: the visible branches, laid out once per shown set, with pan and zoom only. */
export function OrgChartCanvas({ tree, peopleById, openIds, onToggle, onFollow }: Props) {
  const shownIds = visibleIds(tree, openIds);
  const graph = useMemo(
    () => buildGraph(tree, peopleById, shownIds, openIds, onToggle, onFollow),
    [tree, peopleById, shownIds, openIds, onToggle, onFollow],
  );
  const ariaLabels = useMemo(
    () => ({
      "controls.ariaLabel": t("people.orgChart.controls"),
      "controls.zoomIn.ariaLabel": t("people.orgChart.zoomIn"),
      "controls.zoomOut.ariaLabel": t("people.orgChart.zoomOut"),
      "controls.fitView.ariaLabel": t("people.orgChart.fit"),
    }),
    [],
  );
  return (
    <ReactFlow
      nodes={graph.nodes}
      edges={graph.edges}
      nodeTypes={NODE_TYPES}
      fitView
      fitViewOptions={{ padding: 0.2, minZoom: MIN_ZOOM }}
      minZoom={MIN_ZOOM}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable={false}
      deleteKeyCode={null}
      ariaLabelConfig={ariaLabels}
    >
      <Background />
      <Controls position="bottom-left" showInteractive={false} />
    </ReactFlow>
  );
}

/** The shown cards and the reporting lines between them, laid out top down from the current set. */
function buildGraph(
  tree: OrgTree,
  peopleById: ReadonlyMap<string, OrgChartPerson>,
  shownIds: readonly string[],
  openIds: ReadonlySet<string>,
  onToggle: (id: string) => void,
  onFollow: (id: string) => void,
): { nodes: OrgChartCardNode[]; edges: Edge[] } {
  const { positions } = layoutOrgChart(shownIds, tree.childIds);
  const shown = new Set(shownIds);
  const nodes = shownIds.flatMap((id): OrgChartCardNode[] => {
    const person = peopleById.get(id);
    if (!person) return [];
    return [
      {
        id,
        type: "orgChartCard",
        position: positions.get(id) ?? { x: 0, y: 0 },
        // React Flow drops pointer events on a locked node, which would swallow the card's controls.
        style: { pointerEvents: "all" },
        data: {
          person,
          reportCount: tree.childIds.get(id)?.length ?? 0,
          open: openIds.has(id),
          onToggle: () => onToggle(id),
          onFollow: () => onFollow(id),
        },
      },
    ];
  });
  const edges = shownIds.flatMap((id): Edge[] =>
    (tree.childIds.get(id) ?? [])
      .filter((reportId) => shown.has(reportId))
      .map((reportId) => ({
        id: `${id}:${reportId}`,
        source: id,
        target: reportId,
        type: "smoothstep",
        style: { stroke: "var(--color-border)" },
      })),
  );
  return { nodes, edges };
}
