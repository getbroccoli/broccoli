import { type DragEvent, useState } from "react";

/** A drop zone for files: whether files are held over it, and the handlers that hand them on. */
export function useFileDrop(onFiles: (files: File[]) => void) {
  const [dragging, setDragging] = useState(false);
  const dropHandlers = {
    onDragOver: (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      setDragging(true);
    },
    onDragLeave: (event: DragEvent) => {
      // Moving onto something inside the zone leaves the part before it, not the zone.
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
    },
    onDrop: (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      setDragging(false);
      const files = Array.from(event.dataTransfer.files);
      if (files.length > 0) onFiles(files);
    },
  };
  return { dragging, dropHandlers };
}

/** Whether files are dragged over the zone itself, not text and not a dialog opened from inside it. */
function carriesFiles({ currentTarget, target, dataTransfer }: DragEvent) {
  return currentTarget.contains(target as Node) && dataTransfer.types.includes("Files");
}
