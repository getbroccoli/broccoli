import dagre, { type EdgeLabel, type GraphLabel, type NodeLabel } from "@dagrejs/dagre";

/** A card's width on the chart, in pixels. */
export const CARD_WIDTH = 260;

/** A card's height on the chart, in pixels. */
export const CARD_HEIGHT = 112;

/** How many cards with no shown reporting line fit on one row. */
export const ROOT_ROW_SIZE = 4;

/** The gap between two cards on one row, in pixels. */
const NODE_GAP = 24;

/** The gap between two rows of cards, in pixels. */
const RANK_GAP = 56;

/** Where a card's top-left corner sits, as React Flow expects. */
export type OrgChartPosition = { x: number; y: number };

/** A reporting line between two shown people. */
type ShownLine = { managerId: string; reportId: string };

/** Places the shown people top down: team members by generation, and people with no shown manager or reports in a wrapped grid below the teams. */
export function layoutOrgChart(
  ids: readonly string[],
  childIds: ReadonlyMap<string, readonly string[]>,
): { positions: Map<string, OrgChartPosition> } {
  const lines = shownLines(ids, childIds);
  if (lines.length === 0) return { positions: rootGrid(ids, 0) };
  const teamIds = new Set(lines.flatMap(({ managerId, reportId }) => [managerId, reportId]));
  const teamPositions = dagrePositions(
    ids.filter((id) => teamIds.has(id)),
    lines,
  );
  const loners = ids.filter((id) => !teamIds.has(id));
  const positions = new Map([...teamPositions, ...rootGrid(loners, gridStartY(teamPositions))]);
  return { positions };
}

/** The reporting lines between shown people only, in the chart's child order. */
function shownLines(
  ids: readonly string[],
  childIds: ReadonlyMap<string, readonly string[]>,
): ShownLine[] {
  const shown = new Set(ids);
  const lines: ShownLine[] = [];
  for (const [managerId, reportIds] of childIds) {
    if (!shown.has(managerId)) continue;
    for (const reportId of reportIds) {
      if (shown.has(reportId)) lines.push({ managerId, reportId });
    }
  }
  return lines;
}

/** Rows of ROOT_ROW_SIZE cards, left to right then top to bottom, starting at startY. */
function rootGrid(ids: readonly string[], startY: number): Map<string, OrgChartPosition> {
  return new Map(
    ids.map((id, index) => [
      id,
      {
        x: (index % ROOT_ROW_SIZE) * (CARD_WIDTH + NODE_GAP),
        y: startY + Math.floor(index / ROOT_ROW_SIZE) * (CARD_HEIGHT + RANK_GAP),
      },
    ]),
  );
}

/** Dagre's ranks and centring, keeping the child order, for a chart that has reporting lines. */
function dagrePositions(
  ids: readonly string[],
  lines: readonly ShownLine[],
): Map<string, OrgChartPosition> {
  const graph = new dagre.graphlib.Graph<GraphLabel, NodeLabel, EdgeLabel>();
  graph.setGraph({ rankdir: "TB", nodesep: NODE_GAP, ranksep: RANK_GAP });
  graph.setDefaultEdgeLabel(() => ({}));
  for (const id of ids) {
    graph.setNode(id, { width: CARD_WIDTH, height: CARD_HEIGHT });
  }
  for (const { managerId, reportId } of lines) {
    graph.setEdge(managerId, reportId);
  }
  // Dagre's crossing-minimising order swaps siblings, and a top-down tree has no crossings to
  // minimise, so the order the tree inserts its edges is kept.
  dagre.layout(graph, { disableOptimalOrderHeuristic: true });
  const positions = new Map<string, OrgChartPosition>();
  for (const id of ids) {
    const { x = 0, y = 0 } = graph.node(id);
    positions.set(id, { x: x - CARD_WIDTH / 2, y: y - CARD_HEIGHT / 2 });
  }
  return positions;
}

/** One rank gap below the lowest team card, where the loners' grid starts. */
function gridStartY(teamPositions: ReadonlyMap<string, OrgChartPosition>): number {
  const lowestY = Math.max(...[...teamPositions.values()].map(({ y }) => y));
  return lowestY + CARD_HEIGHT + RANK_GAP;
}
