/** Where an own view's tab sits in the strip before a drag moves anything. */
export type ListViewTabBox = { id: string; left: number; width: number };

/** The own views' order with the dragged one where the pointer is; views without a tab stay last. */
export function listViewDragOrder(
  ownIds: readonly string[],
  boxes: readonly ListViewTabBox[],
  draggedId: string,
  pointerX: number,
): string[] {
  const others = boxes.filter(({ id }) => id !== draggedId);
  const passed = others.filter(({ left, width }) => left + width / 2 < pointerX).length;
  const order = others.map(({ id }) => id);
  order.splice(passed, 0, draggedId);
  return [...order, ...ownIds.filter((id) => !order.includes(id))];
}

/** How far each tab moves from its place to stand in the given order. */
export function listViewDragShifts(
  boxes: readonly ListViewTabBox[],
  order: readonly string[],
): Map<string, number> {
  const shifts = new Map<string, number>();
  let left = boxes[0]?.left ?? 0;
  for (const id of order) {
    const box = boxes.find((candidate) => candidate.id === id);
    if (!box) continue;
    shifts.set(id, left - box.left);
    left += box.width;
  }
  return shifts;
}
