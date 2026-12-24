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
  firstName: string;
  /** Whether the person is removing their own. */
  isOwn: boolean;
  loading: boolean;
  failed: boolean;
  onOpenChange: (open: boolean) => void;
  onRemove: () => void;
};

/** Asks before removing the person's bank details; stays open while removing. */
export function RemoveBankDetailsDialog({
  open,
  firstName,
  isOwn,
  loading,
  failed,
  onOpenChange,
  onRemove,
}: Props) {
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!loading) onOpenChange(next);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {isOwn
              ? t("people.bankDetails.removeOwnTitle")
              : t("people.bankDetails.removeTitle", { name: firstName })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {isOwn
              ? t("people.bankDetails.removeOwnDetail")
              : t("people.bankDetails.removeDetail", { name: firstName })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            {t("people.bankDetails.failed")}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={loading}>{t("people.bankDetails.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={loading}
            focusableWhenDisabled
            onClick={onRemove}
          >
            {loading ? t("people.bankDetails.removing") : t("people.bankDetails.removeConfirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
