import { type ReactNode, useState } from "react";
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
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  /** The change cannot be made, so the dialog only says why and closes. */
  refused?: boolean;
  /** Blocks the confirm action, such as while what it changes cannot be read yet. */
  confirmDisabled?: boolean;
  pending: boolean;
  /** Why the last change failed; shown here once this confirmation failed. */
  error?: string;
  children?: ReactNode;
  /** Resolves true once done, which closes the dialog. */
  onConfirm: () => Promise<boolean>;
};

/** Asks the owner to confirm a Studio change before Broccoli makes it. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  destructive,
  refused,
  confirmDisabled,
  pending,
  error,
  children,
  onConfirm,
}: Props) {
  const [failed, setFailed] = useState(false);
  const change = (nextOpen: boolean) => {
    setFailed(false);
    onOpenChange(nextOpen);
  };
  return (
    <AlertDialog open={open} onOpenChange={(nextOpen) => !pending && change(nextOpen)}>
      <AlertDialogContent size="m">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        {failed && error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>
            {t(refused ? "studio.confirm.close" : "studio.confirm.cancel")}
          </AlertDialogCancel>
          {!refused && (
            <AlertDialogAction
              variant={destructive ? "destructive" : "default"}
              disabled={pending || confirmDisabled}
              focusableWhenDisabled
              onClick={() =>
                void onConfirm().then((done) => (done ? change(false) : setFailed(true)))
              }
            >
              {confirmLabel}
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
