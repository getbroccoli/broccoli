import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@broccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = {
  open: boolean;
  title: string;
  /** One line for each gain the change makes. */
  lines: readonly string[];
  confirmLabel: string;
  /** The confirm's own work is still running, so Cancel waits. */
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/** Lists what a save or a deactivation gains before it happens; Cancel is the default, and Escape cancels too. */
export function RiskyChangeDialog({
  open,
  title,
  lines,
  confirmLabel,
  pending = false,
  onConfirm,
  onCancel,
}: Props) {
  return (
    <AlertDialog open={open} onOpenChange={(nextOpen) => !nextOpen && !pending && onCancel()}>
      <AlertDialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] flex-col sm:!max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
        </AlertDialogHeader>
        <ul className="subtle-scrollbar min-h-0 flex-1 list-disc overflow-y-auto pl-5 text-sm">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <AlertDialogFooter className="shrink-0">
          <AlertDialogCancel disabled={pending}>
            {t("settings.permissions.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction disabled={pending} onClick={onConfirm}>
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
