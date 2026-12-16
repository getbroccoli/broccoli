import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";

import type { ResolvedListView } from "./personalListViews";

type DragPersonal = {
  tabs: readonly ResolvedListView[];
  beginDrag: () => void;
  commitDrag: (ownIds: readonly string[], movedId: string) => void;
  cancelDrag: () => void;
};

type DragStart = { pointerId: number; rowId: string; startX: number; startY: number };

type GestureInput = {
  event: ReactPointerEvent<HTMLElement>;
  rowId: string;
  strip: Element | null;
  latest: { current: DragPersonal };
  setDraggingId: (id: string | null) => void;
  setPreviewOrder: (order: string[] | null) => void;
  dragCleanup: { current: (() => void) | null };
};

/** How far a pointer moves before dragging an own view starts. */
const DRAG_DISTANCE = 5;

/** Pointer and escape handling for dragging an own view tab in the desktop tab row. */
export function useListViewDrag(personal: DragPersonal) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [previewOrder, setPreviewOrder] = useState<string[] | null>(null);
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
    const tab = event.currentTarget.closest('[role="tab"]');
    const strip = event.currentTarget.closest('[role="tablist"]') ?? tab?.parentElement ?? null;
    dragCleanup.current = startDragGesture({
      event,
      rowId,
      strip,
      latest,
      setDraggingId,
      setPreviewOrder,
      dragCleanup,
    });
  };
  return { draggingId, previewOrder, startDrag };
}

function startDragGesture(input: GestureInput): () => void {
  const gesture = dragGestureOf(input);
  window.addEventListener("pointermove", gesture.move);
  window.addEventListener("pointerup", gesture.up);
  window.addEventListener("pointercancel", gesture.cancel);
  window.addEventListener("keydown", gesture.keyDown);
  window.addEventListener("blur", gesture.abort);
  return gesture.cleanup;
}

function dragGestureOf(input: GestureInput) {
  const { event, rowId, strip, latest, setDraggingId, setPreviewOrder, dragCleanup } = input;
  const start: DragStart = {
    pointerId: event.pointerId,
    rowId,
    startX: event.clientX,
    startY: event.clientY,
  };
  let active = false;
  let cancelled = false;
  let currentOrder: string[] = [];
  let centers = new Map<string, number>();
  const gesture = {
    move(this: void, moveEvent: PointerEvent) {
      if (cancelled || moveEvent.pointerId !== start.pointerId) return;
      if (!active) {
        if (!movedEnough(start, moveEvent)) return;
        if (!strip?.isConnected) {
          gesture.abort();
          return;
        }
        centers = ownTabCentersOf(strip);
        if (centers.size === 0) {
          gesture.abort();
          return;
        }
        active = true;
        currentOrder = ownRowIdsOf(latest.current.tabs);
        latest.current.beginDrag();
        setDraggingId(rowId);
        setPreviewOrder(currentOrder);
      } else if (moveEvent.pointerType === "mouse" && moveEvent.buttons === 0) {
        gesture.abort();
        return;
      }
      if (!strip?.isConnected) {
        gesture.abort();
        return;
      }
      const next = ownOrderAtPointer(currentOrder, rowId, moveEvent.clientX, centers);
      if (!next) {
        gesture.abort();
        return;
      }
      if (!sameOrder(currentOrder, next)) {
        currentOrder = next;
        setPreviewOrder(next);
      }
    },
    up(this: void, upEvent: PointerEvent) {
      if (upEvent.pointerId !== start.pointerId) return;
      if (active && !strip?.isConnected) {
        gesture.abort();
        return;
      }
      gesture.cleanup();
      if (!active) return;
      suppressNextClick();
      setDraggingId(null);
      setPreviewOrder(null);
      latest.current.commitDrag(currentOrder, rowId);
    },
    cancel(this: void, cancelEvent: PointerEvent) {
      if (cancelEvent.pointerId !== start.pointerId) return;
      if (active) gesture.abort();
      else gesture.cleanup();
    },
    keyDown(this: void, keyEvent: KeyboardEvent) {
      if (keyEvent.key !== "Escape" || !active || cancelled) return;
      keyEvent.preventDefault();
      gesture.abort();
    },
    abort(this: void) {
      if (cancelled) return;
      cancelled = true;
      gesture.cleanup();
      if (!active) return;
      setDraggingId(null);
      setPreviewOrder(null);
      latest.current.cancelDrag();
      suppressNextClick();
    },
    cleanup(this: void) {
      window.removeEventListener("pointermove", gesture.move);
      window.removeEventListener("pointerup", gesture.up);
      window.removeEventListener("pointercancel", gesture.cancel);
      window.removeEventListener("keydown", gesture.keyDown);
      window.removeEventListener("blur", gesture.abort);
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

function ownTabCentersOf(strip: Element): Map<string, number> {
  const centers = new Map<string, number>();
  for (const element of strip.querySelectorAll("[data-list-view-grip-id]")) {
    const id = element.getAttribute("data-list-view-grip-id");
    const tab = element.closest('[role="tab"]');
    const rect = tab?.getBoundingClientRect();
    if (id && rect) centers.set(id, rect.left + rect.width / 2);
  }
  return centers;
}

function ownOrderAtPointer(
  currentOwnIds: readonly string[],
  draggedId: string,
  pointerX: number,
  centers: ReadonlyMap<string, number>,
): string[] | null {
  const rendered: { id: string; center: number }[] = [];
  const unrendered: string[] = [];
  for (const id of currentOwnIds) {
    if (id === draggedId) continue;
    const center = centers.get(id);
    if (center !== undefined) rendered.push({ id, center });
    else unrendered.push(id);
  }
  if (rendered.length === 0) return null;
  const insertion = rendered.filter(({ center }) => center < pointerX).length;
  const next = rendered.map(({ id }) => id);
  next.splice(insertion, 0, draggedId);
  return [...next, ...unrendered];
}

function sameOrder(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

function suppressNextClick(): void {
  const cleanup = () => {
    window.removeEventListener("click", swallow, true);
    window.removeEventListener("pointerdown", onPointerDown, true);
  };
  const swallow = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    cleanup();
  };
  const onPointerDown = () => cleanup();
  window.addEventListener("click", swallow, true);
  window.addEventListener("pointerdown", onPointerDown, true);
}
