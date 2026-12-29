import type { ReactNode } from "react";
import { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";

type Props = { children: ReactNode };

/** The sheets printed, outside the app shell, and only while this page is open. */
export function PrintPortal({ children }: Props) {
  const node = useMemo(() => {
    const element = document.createElement("div");
    element.className = "labels-print";
    return element;
  }, []);
  useEffect(() => {
    document.body.append(node);
    document.body.classList.add("labels-printing");
    return () => {
      node.remove();
      document.body.classList.remove("labels-printing");
    };
  }, [node]);
  return createPortal(children, node);
}
