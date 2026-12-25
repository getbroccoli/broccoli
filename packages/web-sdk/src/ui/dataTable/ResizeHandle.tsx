import type { KeyboardEvent, PointerEvent } from "react";

import { t } from "../../copy";

type Props = {
  /** Its accessible name, such as "Resize Name". */
  label: string;
  /** The column's set width in pixels; undefined while it is automatic. */
  width: number | undefined;
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  onDoubleClick: () => void;
};

/**
 * A column header's right edge: drag it to set the column's width, double-click it to go back to
 * automatic, and press Left or Right to move it by a step. It sits outside the drag handle.
 */
export function ResizeHandle({ label, width, onPointerDown, onKeyDown, onDoubleClick }: Props) {
  return (
    <span
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      // Without a value of its own, a screen reader says 50.
      aria-valuenow={width ?? 0}
      aria-valuetext={
        width === undefined
          ? t("table.automaticWidth")
          : t("table.columnWidth", { width: String(Math.round(width)) })
      }
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onDoubleClick={onDoubleClick}
      onClick={(event) => event.stopPropagation()}
      className="absolute top-0 right-0 z-10 h-full w-1.5 cursor-col-resize touch-none rounded-sm outline-none select-none hover:bg-border focus-visible:bg-ring"
    />
  );
}
