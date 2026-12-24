import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";

import { listViewDragOrder, listViewDragShifts, type ListViewTabBox } from "./listViewDragLayout";
import type { ResolvedListView } from "./personalListViews";
import { trackPointerDrag } from "./trackPointerDrag";

type DragPersonal = {
  tabs: readonly ResolvedListView[];
  beginDrag: () => void;
  commitDrag: (ownIds: readonly string[], movedId: string) => void;
  cancelDrag: () => void;
};

type ListViewDrag = {
  id: string;
  /** How far the held tab is from its place. */
  offset: number;
  /** How far each other tab stands aside. */
  shifts: ReadonlyMap<string, number>;
};

/** Dragging an own view's tab: the tabs stay in place in the page and only shift until release. */
export function useListViewDrag(personal: DragPersonal) {
  const stripRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<ListViewDrag | null>(null);
  const { settling, settle } = useSettlingTabs(stripRef);
  const cancelPress = useRef<(() => void) | null>(null);
  const latest = useRef(personal);
  useEffect(() => {
    latest.current = personal;
  });
  useEffect(() => () => cancelPress.current?.(), []);
  const startDrag = (event: ReactPointerEvent<HTMLElement>, id: string) => {
    if (event.button !== 0) return;
    cancelPress.current?.();
    let boxes: ListViewTabBox[] = [];
    let order: string[] = [];
    const release = () => {
      settle();
      setDrag(null);
    };
    cancelPress.current = trackPointerDrag(event, {
      onStart: () => {
        boxes = tabBoxesOf(stripRef.current);
        latest.current.beginDrag();
      },
      onMove: (pointerX, offset) => {
        order = listViewDragOrder(ownIdsOf(latest.current.tabs), boxes, id, pointerX);
        setDrag({ id, offset, shifts: listViewDragShifts(boxes, order) });
      },
      onDrop: () => {
        release();
        latest.current.commitDrag(order, id);
      },
      onCancel: () => {
        release();
        latest.current.cancelDrag();
      },
    });
  };
  return { stripRef, drag, moving: drag !== null || settling, startDrag };
}

/** Slides every own tab from where a drag left it to where it now belongs. */
function useSettlingTabs(stripRef: { current: HTMLElement | null }) {
  const [released, setReleased] = useState<ReadonlyMap<string, number> | null>(null);
  useEffect(() => {
    if (!released) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const slides = ownTabsOf(stripRef.current).flatMap(({ id, element }) => {
      const from = (released.get(id) ?? 0) - element.getBoundingClientRect().left;
      if (still || !released.has(id) || Math.abs(from) < 1) return [];
      return element.animate([{ transform: `translateX(${from}px)` }, { transform: "none" }], {
        duration: 200,
        easing: "cubic-bezier(.2,.8,.2,1)",
      });
    });
    let current = true;
    void Promise.allSettled(slides.map(({ finished }) => finished)).then(() => {
      // One more pass once the tabs stand still, so the strip's sliding background finds its place unseen.
      if (current) setReleased(slides.length > 0 ? new Map() : null);
    });
    return () => {
      current = false;
      for (const slide of slides) slide.cancel();
    };
  }, [released, stripRef]);
  return {
    settling: released !== null,
    settle: () =>
      setReleased(new Map(tabBoxesOf(stripRef.current).map(({ id, left }) => [id, left]))),
  };
}

function tabBoxesOf(strip: HTMLElement | null): ListViewTabBox[] {
  return ownTabsOf(strip).map(({ id, element }) => {
    const { left, width } = element.getBoundingClientRect();
    return { id, left, width };
  });
}

function ownTabsOf(strip: HTMLElement | null): { id: string; element: HTMLElement }[] {
  const elements = strip?.querySelectorAll<HTMLElement>("[data-list-view-id]") ?? [];
  return [...elements].map((element) => ({ id: element.dataset.listViewId!, element }));
}

function ownIdsOf(tabs: readonly ResolvedListView[]): string[] {
  return tabs.flatMap(({ own, row }) => (own && row ? [row.id] : []));
}
