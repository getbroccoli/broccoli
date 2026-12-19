import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";

import { LABEL_SHEET } from "../labelSheet";

import { LabelSheets, type SheetProps } from "./LabelSheets";

const SHEET_WIDTH_PX = (LABEL_SHEET.pageWidthMm / 25.4) * 96;

type Props = SheetProps;

/** The sheets scaled to the width of the preview, still at A4 proportions. */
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

/** How far to zoom a 210mm sheet so it fits the preview. */
function useSheetZoom() {
  const frame = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useLayoutEffect(() => {
    const node = frame.current;
    if (!node) return;
    const apply = () => {
      const width = node.clientWidth;
      setZoom(width > 0 ? Math.min(1, width / SHEET_WIDTH_PX) : 1);
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { frame, zoom };
}
