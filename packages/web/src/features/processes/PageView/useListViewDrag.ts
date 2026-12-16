import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";

import type { ResolvedListView } from "./personalListViews";

type DragPersonal = {
  tabs: readonly ResolvedListView[];
  beginDrag: () => void;
  previewDragOwnOrder: (ownIds: readonly string[]) => void;
  commitDrag: (ownIds: readonly string[], movedId: string) => void;
  cancelDrag: () => void;
};

type DragStart = { pointerId: number; rowId: string; startX: number; startY: number };

type GestureInput = {
  event: ReactPointerEvent<HTMLElement>;
  rowId: string;
  latest: { current: DragPersonal };
  setDraggingId: (id: string | null) => void;
  dragCleanup: { current: (() => void) | null };
};

/** How far a pointer moves before dragging an own view starts. */
const DRAG_DISTANCE = 5;

/** Pointer and escape handling for dragging an own view tab in the desktop tab row. */
export function useListViewDrag(personal: DragPersonal) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragCleanup = useRef<(() => void) | null>(null);
  const latest = useRef(personal);
  useEffect(() => {
    latest.current = personal;
  });
  useEffect(
    () => () => {
      const cleanup = dragCleanup.current;
      if (!cleanup) return;
      cleanup();
      latest.current.cancelDrag();
    },
    [],
  );
  const startDrag = (event: ReactPointerEvent<HTMLElement>, rowId: string) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (dragCleanup.current) return;
    event.preventDefault();
    event.stopPropagation();
    dragCleanup.current = startDragGesture({ event, rowId, latest, setDraggingId, dragCleanup });
  };
  return { draggingId, startDrag };
}

function startDragGesture(input: GestureInput): () => void {
  const gesture = dragGestureOf(input);
  window.addEventListener("pointermove", gesture.move);
  window.addEventListener("pointerup", gesture.up);
  window.addEventListener("pointercancel", gesture.cancel);
  window.addEventListener("keydown", gesture.keyDown);
  return gesture.cleanup;
}

function dragGestureOf({ event, rowId, latest, setDraggingId, dragCleanup }: GestureInput) {
  const start: DragStart = {
    pointerId: event.pointerId,
    rowId,
    startX: event.clientX,
    startY: event.clientY,
  };
  let active = false;
  let cancelled = false;
  let currentOrder: string[] = [];
  const gesture = {
    move(this: void, moveEvent: PointerEvent) {
      if (cancelled || moveEvent.pointerId !== start.pointerId) return;
      if (!active) {
        if (!movedEnough(start, moveEvent)) return;
        active = true;
        currentOrder = ownRowIdsOf(latest.current.tabs);
        latest.current.beginDrag();
        setDraggingId(rowId);
      }
      const next = ownOrderAtPointer(currentOrder, rowId, moveEvent.clientX);
      if (!sameOrder(currentOrder, next)) {
        currentOrder = next;
        latest.current.previewDragOwnOrder(next);
      }
    },
    up(this: void, upEvent: PointerEvent) {
      gesture.finish(upEvent, false);
    },
    cancel(this: void, cancelEvent: PointerEvent) {
      gesture.finish(cancelEvent, true);
    },
    keyDown(this: void, keyEvent: KeyboardEvent) {
      if (keyEvent.key !== "Escape" || !active || cancelled) return;
      keyEvent.preventDefault();
      cancelled = true;
      setDraggingId(null);
      latest.current.cancelDrag();
    },
    finish(this: void, finishEvent: PointerEvent, pointerCancelled: boolean) {
      if (finishEvent.pointerId !== start.pointerId) return;
      gesture.cleanup();
      if (!active && !cancelled) return;
      suppressNextClick();
      setDraggingId(null);
      if (cancelled || pointerCancelled) latest.current.cancelDrag();
      else latest.current.commitDrag(currentOrder, rowId);
    },
    cleanup(this: void) {
      window.removeEventListener("pointermove", gesture.move);
      window.removeEventListener("pointerup", gesture.up);
      window.removeEventListener("pointercancel", gesture.cancel);
      window.removeEventListener("keydown", gesture.keyDown);
      dragCleanup.current = null;
    },
  };
  return gesture;
}

function movedEnough(start: DragStart, moveEvent: PointerEvent): boolean {
  return (
    Math.hypot(moveEvent.clientX - start.startX, moveEvent.clientY - start.startY) >= DRAG_DISTANCE
  );
}

function ownRowIdsOf(tabs: readonly ResolvedListView[]): string[] {
  return tabs.filter(({ own }) => own).flatMap(({ row }) => (row ? [row.id] : []));
}

function ownOrderAtPointer(
  currentOwnIds: readonly string[],
  draggedId: string,
  pointerX: number,
): string[] {
  const elements = new Map<string, Element>();
  for (const element of document.querySelectorAll("[data-list-view-grip-id]")) {
    const id = element.getAttribute("data-list-view-grip-id");
    if (id) elements.set(id, element);
  }
  const rendered: { id: string; center: number }[] = [];
  const unrendered: string[] = [];
  for (const id of currentOwnIds) {
    if (id === draggedId) continue;
    const element = elements.get(id);
    const tab = element?.closest('[role="tab"]') ?? element;
    const rect = tab?.getBoundingClientRect();
    if (rect) rendered.push({ id, center: rect.left + rect.width / 2 });
    else unrendered.push(id);
  }
  const insertion = rendered.filter(({ center }) => center < pointerX).length;
  const next = rendered.map(({ id }) => id);
  next.splice(insertion, 0, draggedId);
  return [...next, ...unrendered];
}

function sameOrder(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

function suppressNextClick(): void {
  const swallow = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener("click", swallow, true);
  setTimeout(() => window.removeEventListener("click", swallow, true), 0);
}
