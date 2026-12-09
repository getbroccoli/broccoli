import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { RiskLabel } from "./profileRisks";

type Props = {
  open: boolean;
  title: string;
  /** Who the change reaches, above the gains; no line when the change reaches nobody. */
  intro?: string;
  /** One line for each gain the change makes. */
  lines: readonly RiskLabel[];
  /** The footnote under the gains, when the dialog has one. */
  note?: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
};

/** Lists what a save or a deactivation gains before it happens; Cancel is the default, and Escape cancels too. */
export function RiskyChangeDialog({
  open,
  title,
  intro,
  lines,
  note,
  confirmLabel,
  onConfirm,
  onCancel,
}: Props) {
  return (
    <AlertDialog open={open} onOpenChange={(nextOpen) => !nextOpen && onCancel()}>
      <AlertDialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] flex-col sm:!max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {intro && <AlertDialogDescription>{intro}</AlertDialogDescription>}
        </AlertDialogHeader>
        <ul className="subtle-scrollbar min-h-0 flex-1 list-disc overflow-y-auto pl-5 text-sm">
          {lines.map((line) => (
            <li key={line.name}>
              <strong className="font-medium">{line.name}</strong>
              {line.why && <>: {line.why}</>}
            </li>
          ))}
        </ul>
        {note && <p className="text-sm text-muted-foreground">{note}</p>}
        <AlertDialogFooter className="shrink-0">
          <AlertDialogCancel>{t("settings.permissions.cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>{confirmLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
