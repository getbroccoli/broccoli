import type { KeyboardEvent, PointerEvent } from "react";
import { useState } from "react";

import { clampWidth, withoutWidth, withWidth } from "./tableColumns";

/** How far an arrow key moves a column's edge. */
const KEY_STEP = 16;

/** The widths while a resize runs, and the controls each header's edge takes. */
export function useColumnResize(
  widths: Readonly<Record<string, number>>,
  save: (widths: Record<string, number>) => void,
) {
  // A drag shows its width before it is saved, so the table follows the pointer rather than the store.
  const [draft, setDraft] = useState<Record<string, number>>({});
  const shown = { ...widths, ...draft };
  return {
    widths: shown,
    controlsOf: (id: string, isFirst: boolean, label: string) => ({
      label,
      onPointerDown: (event: PointerEvent<HTMLElement>) =>
        startResize(
          event,
          id,
          isFirst,
          widthAt(event.currentTarget, shown, id),
          widths,
          save,
          setDraft,
        ),
      onKeyDown: (event: KeyboardEvent<HTMLElement>) =>
        nudge(event, id, isFirst, widthAt(event.currentTarget, shown, id), widths, save),
      onDoubleClick: () => save(withoutWidth(widths, id)),
    }),
  };
}

/** A column's width: the one set, or the header's own while it is still automatic. */
function widthAt(
  handle: HTMLElement,
  widths: Readonly<Record<string, number>>,
  id: string,
): number {
  return widths[id] ?? handle.parentElement?.getBoundingClientRect().width ?? 0;
}

/** Follows the pointer, showing the new width live and saving it when the drag ends. */
function startResize(
  event: PointerEvent<HTMLElement>,
  id: string,
  isFirst: boolean,
  startWidth: number,
  widths: Readonly<Record<string, number>>,
  save: (widths: Record<string, number>) => void,
  setDraft: (draft: Record<string, number>) => void,
) {
  // The handle is outside the drag listeners, and its press starts no drag of its own.
  event.preventDefault();
  event.stopPropagation();
  const startX = event.clientX;
  let width: number | undefined;
  const show = (next: number) => {
    width = clampWidth(startWidth + next, isFirst);
    setDraft({ ...widths, [id]: width });
  };
  const move = (moveEvent: globalThis.PointerEvent) => show(moveEvent.clientX - startX);
  const end = (endEvent: globalThis.PointerEvent) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    setDraft({});
    // A press without a move leaves the column automatic; a cancelled drag keeps the old width.
    if (endEvent.type === "pointerup" && width !== undefined)
      save(withWidth(widths, id, width, isFirst));
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}

/** Left and Right move a focused handle's edge by a step, so a keyboard sets widths too. */
function nudge(
  event: KeyboardEvent<HTMLElement>,
  id: string,
  isFirst: boolean,
  current: number,
  widths: Readonly<Record<string, number>>,
  save: (widths: Record<string, number>) => void,
) {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  const step = event.key === "ArrowLeft" ? -KEY_STEP : KEY_STEP;
  save(withWidth(widths, id, current + step, isFirst));
}
