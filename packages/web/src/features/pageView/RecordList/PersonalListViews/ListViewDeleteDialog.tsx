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

import type { ResolvedListView } from "../personalListViews";

type Props = {
  target: ResolvedListView | null;
  onCancel: () => void;
  onConfirm: () => void;
};

/** Confirms deleting one view, with the exact promise that the records stay. */
export function ListViewDeleteDialog({ target, onCancel, onConfirm }: Props) {
  return (
    <AlertDialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("processes.list.deleteView")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("processes.list.deleteConfirm", { name: target?.name ?? "" })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("processes.list.cancel")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>
            {t("processes.list.delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
