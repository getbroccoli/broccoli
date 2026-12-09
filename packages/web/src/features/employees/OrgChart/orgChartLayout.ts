/** A card's width on the chart, in pixels. */
export const CARD_WIDTH = 232;

/** A card's height on the chart, in pixels. */
export const CARD_HEIGHT = 76;

/** How many cards with no shown reporting line fit on one row. */
export const ROOT_ROW_SIZE = 5;

/** The gap between two cards on one row, in pixels. */
const NODE_GAP = 24;

/** The gap between two rows of cards, in pixels. */
const RANK_GAP = 56;

/** The gap both ways between the cards of people with no reporting lines, in pixels. */
const GRID_GAP = 16;

/** The room each side of a grid wider than its pane, in pixels. */
const GRID_SIDE_ROOM = 32;

/** The room above a grid's first row, in pixels. */
const GRID_TOP_ROOM = 20;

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
  const teamPositions = treePositions(
    ids.filter((id) => teamIds.has(id)),
    lines,
  );
  const loners = ids.filter((id) => !teamIds.has(id));
  const positions = new Map([...teamPositions, ...rootGrid(loners, gridStartY(teamPositions))]);
  return { positions };
}

/** The rectangle around every card, with all zeros when there are none. */
export function layoutBounds(positions: ReadonlyMap<string, OrgChartPosition>): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  if (positions.size === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const { x, y } of positions.values()) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + CARD_WIDTH);
    bottom = Math.max(bottom, y + CARD_HEIGHT);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The zoom and position that centre a grid of cards in the pane, at full size unless it is wider. */
export function gridViewport(
  gridWidth: number,
  paneWidth: number,
): { x: number; y: number; zoom: number } {
  const zoom = Math.min(1, (paneWidth - GRID_SIDE_ROOM * 2) / gridWidth);
  return { x: (paneWidth - gridWidth * zoom) / 2, y: GRID_TOP_ROOM, zoom };
}

/** Whether a row of direct reports is wider than the pane at the focus zoom, so it needs a drag. */
export function teamRowOverflows(count: number, paneWidth: number): boolean {
  return count * (CARD_WIDTH + NODE_GAP) - NODE_GAP > paneWidth;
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
        x: (index % ROOT_ROW_SIZE) * (CARD_WIDTH + GRID_GAP),
        y: startY + Math.floor(index / ROOT_ROW_SIZE) * (CARD_HEIGHT + GRID_GAP),
      },
    ]),
  );
}

/**
 * A top-down tree: each depth is a row, leaves take the next free slot left to right, and a
 * manager sits centred over their first and last shown report.
 */
function treePositions(
  ids: readonly string[],
  lines: readonly ShownLine[],
): Map<string, OrgChartPosition> {
  const reportsById = new Map<string, string[]>();
  const reportIds = new Set<string>();
  for (const { managerId, reportId } of lines) {
    const reports = reportsById.get(managerId) ?? [];
    reports.push(reportId);
    reportsById.set(managerId, reports);
    reportIds.add(reportId);
  }
  const positions = new Map<string, OrgChartPosition>();
  let nextLeaf = 0;
  const placeBranch = (id: string, depth: number): number => {
    const reports = reportsById.get(id) ?? [];
    let x: number;
    if (reports.length === 0) {
      x = nextLeaf * (CARD_WIDTH + NODE_GAP);
      nextLeaf += 1;
    } else {
      let firstX = 0;
      let lastX = 0;
      for (const [index, reportId] of reports.entries()) {
        const reportX = placeBranch(reportId, depth + 1);
        if (index === 0) firstX = reportX;
        lastX = reportX;
      }
      x = (firstX + lastX) / 2;
    }
    positions.set(id, { x, y: depth * (CARD_HEIGHT + RANK_GAP) });
    return x;
  };
  for (const id of ids) {
    if (!reportIds.has(id)) placeBranch(id, 0);
  }
  return positions;
}

/** One rank gap below the lowest team card, where the loners' grid starts. */
function gridStartY(teamPositions: ReadonlyMap<string, OrgChartPosition>): number {
  const { y, height } = layoutBounds(teamPositions);
  return y + height + RANK_GAP;
}
