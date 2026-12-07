import dagre, { type EdgeLabel, type GraphLabel, type NodeLabel } from "@dagrejs/dagre";

/** A card's width on the chart, in pixels. */
export const CARD_WIDTH = 260;

/** A card's height on the chart, in pixels. */
export const CARD_HEIGHT = 96;

/** The gap between two cards on one row, in pixels. */
const NODE_GAP = 24;

/** The gap between two rows of cards, in pixels. */
const RANK_GAP = 56;

/** Where a card's top-left corner sits, as React Flow expects. */
export type OrgChartPosition = { x: number; y: number };

/** Places the shown people top down, one row per generation, with reports under their manager. */
export function layoutOrgChart(
  ids: readonly string[],
  childIds: ReadonlyMap<string, readonly string[]>,
): { positions: Map<string, OrgChartPosition> } {
  const graph = new dagre.graphlib.Graph<GraphLabel, NodeLabel, EdgeLabel>();
  graph.setGraph({ rankdir: "TB", nodesep: NODE_GAP, ranksep: RANK_GAP });
  graph.setDefaultEdgeLabel(() => ({}));
  const shown = new Set(ids);
  for (const id of ids) {
    graph.setNode(id, { width: CARD_WIDTH, height: CARD_HEIGHT });
  }
  for (const [managerId, reports] of childIds) {
    if (!shown.has(managerId)) {
      continue;
    }
    // Dagre places a manager's successors right to left in insertion order, so the tree's
    // left-to-right order needs the reverse insertion.
    for (const reportId of [...reports].reverse()) {
      if (shown.has(reportId)) {
        graph.setEdge(managerId, reportId);
      }
    }
  }
  dagre.layout(graph);
  const positions = new Map<string, OrgChartPosition>();
  for (const id of ids) {
    const { x = 0, y = 0 } = graph.node(id);
    positions.set(id, { x: x - CARD_WIDTH / 2, y: y - CARD_HEIGHT / 2 });
  }
  return { positions };
}
