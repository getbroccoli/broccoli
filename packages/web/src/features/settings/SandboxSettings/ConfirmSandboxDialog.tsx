import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@broccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  pending: boolean;
  /** Why the last change failed; shown here once this confirmation failed. */
  error?: string;
  /** Resolves true once done, which closes the dialog. */
  onConfirm: () => Promise<boolean>;
};

/** Asks the owner to confirm a reset or a delete, which can't be undone. */
export function ConfirmSandboxDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  destructive,
  pending,
  error,
  onConfirm,
}: Props) {
  const [failed, setFailed] = useState(false);
  const change = (nextOpen: boolean) => {
    setFailed(false);
    onOpenChange(nextOpen);
  };
  return (
    <AlertDialog open={open} onOpenChange={(nextOpen) => !pending && change(nextOpen)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {failed && error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{t("sandboxes.confirm.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            variant={destructive ? "destructive" : "default"}
            disabled={pending}
            focusableWhenDisabled
            onClick={() =>
              void onConfirm().then((done) => (done ? change(false) : setFailed(true)))
            }
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
