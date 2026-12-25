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

type Props = {
  open: boolean;
  profileLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
};

/** Asks before deleting a custom profile, whose permissions would have to be set up again. */
export function DeleteProfileDialog({ open, profileLabel, onCancel, onConfirm }: Props) {
  return (
    <AlertDialog open={open} onOpenChange={(nextOpen) => !nextOpen && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("settings.permissions.delete.title", { name: profileLabel })}
          </AlertDialogTitle>
          <AlertDialogDescription>{t("settings.permissions.delete.detail")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("settings.permissions.cancel")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>
            {t("settings.permissions.delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
