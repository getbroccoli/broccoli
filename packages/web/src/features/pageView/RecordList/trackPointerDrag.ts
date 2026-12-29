import type { PointerEvent as ReactPointerEvent } from "react";

type Handlers = {
  /** The pointer moved far enough for the press to be a drag. */
  onStart: () => void;
  onMove: (pointerX: number, offset: number) => void;
  onDrop: () => void;
  onCancel: () => void;
};

/** How far a pointer moves before a press becomes a drag. */
const DRAG_DISTANCE = 5;

/**
 * Follows one press until it is released. A press that never moves far stays a click; a drag never
 * clicks. Escape, a lost pointer or a blurred window cancels. Returns a function that cancels too.
 */
export function trackPointerDrag(
  { pointerId, clientX: startX, clientY: startY }: ReactPointerEvent<HTMLElement>,
  { onStart, onMove, onDrop, onCancel }: Handlers,
): () => void {
  const listeners = new AbortController();
  let dragging = false;
  const finish = (onFinish: () => void) => {
    listeners.abort();
    if (!dragging) return;
    dragging = false;
    suppressNextClick();
    onFinish();
  };
  const cancel = () => finish(onCancel);
  const move = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && event.buttons === 0) {
      cancel();
      return;
    }
    if (!dragging) {
      if (Math.hypot(event.clientX - startX, event.clientY - startY) < DRAG_DISTANCE) return;
      dragging = true;
      onStart();
    }
    onMove(event.clientX, event.clientX - startX);
  };
  const options = { signal: listeners.signal };
  const onPointer = (
    type: "pointermove" | "pointerup" | "pointercancel",
    handle: (event: PointerEvent) => void,
  ) =>
    window.addEventListener(
      type,
      (event) => {
        if (event.pointerId === pointerId) handle(event);
      },
      options,
    );
  onPointer("pointermove", move);
  onPointer("pointerup", () => finish(onDrop));
  onPointer("pointercancel", cancel);
  const cancelOnEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !dragging) return;
    event.preventDefault();
    cancel();
  };
  window.addEventListener("keydown", cancelOnEscape, options);
  window.addEventListener("blur", cancel, options);
  return cancel;
}

/** Swallows the click a browser sends when a dragged pointer is released. */
function suppressNextClick(): void {
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  window.addEventListener(
    "click",
    (event) => {
      // A key or a screen reader clicked, not the released pointer.
      if (event.detail === 0) return;
      event.preventDefault();
      event.stopPropagation();
      listeners.abort();
    },
    options,
  );
  window.addEventListener("pointerdown", () => listeners.abort(), options);
}
