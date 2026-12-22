import { UploadSimple } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import { t } from "@/i18n";
import { useFileDrop } from "@/lib/useFileDrop";

type Props = {
  /** Whether the viewer may add documents; a drop does nothing otherwise. */
  canAdd: boolean;
  /** The open folder's name, when it takes the files; absent when the dialog asks for one. */
  place: string | undefined;
  onDrop: (files: File[]) => void;
  children: ReactNode;
};

/** The table as a drop zone, which says where files held over it go. */
export function DocumentDropArea({ canAdd, place, onDrop, children }: Props) {
  const { dragging, dropHandlers } = useFileDrop((files) => {
    if (canAdd) onDrop(files);
  });
  return (
    <div className="relative" {...dropHandlers}>
      {children}
      {dragging && canAdd && (
        <div className="pointer-events-none absolute inset-0 z-30 rounded-xl bg-card/80 p-1.5">
          <div className="flex size-full flex-col items-center justify-center rounded-lg border-[1.5px] border-dashed border-brand bg-brand-soft/40 px-6 text-center">
            {/* Sticky keeps the message on screen over a table longer than the window. */}
            <div className="sticky top-6 bottom-6 flex flex-col items-center gap-2">
              <span className="flex size-10 items-center justify-center rounded-xl bg-card shadow-[0_1px_2px_rgba(33,30,23,0.06)] ring-1 ring-border">
                <UploadSimple size={20} aria-hidden />
              </span>
              <p className="text-sm font-medium">
                {place ? t("documents.folders.dropIn", { place }) : t("documents.folders.drop")}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
