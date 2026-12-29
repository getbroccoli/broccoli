import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";

import { previewZoom } from "../labelSheet";

import { LabelSheets, type SheetProps } from "./LabelSheets";

type Props = SheetProps;

/** The sheets scaled so one whole sheet fits the preview, still at A4 proportions. */
export function LabelPreview(props: Props) {
  const { frame, zoom } = useSheetZoom();
  return (
    <div className="min-w-0 flex-1 rounded-xl bg-muted p-4 md:p-6">
      <div ref={frame} className="overflow-x-auto">
        <div className="labels-preview-sheets" style={{ "--labels-zoom": zoom } as CSSProperties}>
          <LabelSheets {...props} />
        </div>
      </div>
    </div>
  );
}

/** The room under the preview before the card edge, so the sheet ends inside the page. */
function frameHeight(node: HTMLElement): number {
  const top = node.getBoundingClientRect().top;
  const scroller = scrollBox(node);
  const bottom = scroller ? scroller.getBoundingClientRect().bottom : window.innerHeight;
  const pad = node.parentElement
    ? Number.parseFloat(getComputedStyle(node.parentElement).paddingBottom) || 0
    : 0;
  return Math.max(0, bottom - top - pad);
}

function scrollBox(node: HTMLElement): HTMLElement | null {
  let current = node.parentElement;
  while (current) {
    const overflow = getComputedStyle(current).overflowY;
    if (overflow === "auto" || overflow === "scroll") return current;
    current = current.parentElement;
  }
  return null;
}

/** How far to zoom one sheet so it fits the preview. */
function useSheetZoom() {
  const frame = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useLayoutEffect(() => {
    const node = frame.current;
    if (!node) return;
    const apply = () => setZoom(previewZoom(node.clientWidth, frameHeight(node)));
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(node);
    window.addEventListener("resize", apply);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", apply);
    };
  }, []);
  return { frame, zoom };
}
