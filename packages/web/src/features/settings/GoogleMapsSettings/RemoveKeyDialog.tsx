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
  loading: boolean;
  failed: boolean;
  onOpenChange: (open: boolean) => void;
  onRemove: () => void;
};

/** Asks before removing the key, which Broccoli can't show again; stays open while removing. */
export function RemoveKeyDialog({ open, loading, failed, onOpenChange, onRemove }: Props) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !loading && onOpenChange(next)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("settings.googleMaps.removeTitle")}</AlertDialogTitle>
          <AlertDialogDescription>{t("settings.googleMaps.removeDetail")}</AlertDialogDescription>
        </AlertDialogHeader>
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            {t("settings.googleMaps.removeFailed")}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={loading}>
            {t("settings.googleMaps.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={loading}
            focusableWhenDisabled
            onClick={onRemove}
          >
            {t("settings.googleMaps.remove")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
