import { type ReactNode, type RefObject, useState } from "react";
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
  /** Blocks the confirm action, such as until the owner acknowledges the change. */
  confirmDisabled?: boolean;
  pending: boolean;
  /** Why the last change failed; shown here once this confirmation failed. */
  error?: string;
  /** What comes next, shown on the footer's left so the confirm stays the main action. */
  note?: string;
  children?: ReactNode;
  returnFocus?: RefObject<HTMLElement | null>;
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
  confirmDisabled,
  pending,
  error,
  note,
  children,
  returnFocus,
  onConfirm,
}: Props) {
  const [failed, setFailed] = useState(false);
  const change = (nextOpen: boolean) => {
    setFailed(false);
    onOpenChange(nextOpen);
  };
  return (
    <AlertDialog open={open} onOpenChange={(nextOpen) => !pending && change(nextOpen)}>
      <AlertDialogContent
        finalFocus={returnFocus}
        className={
          children
            ? "max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto sm:!max-w-lg"
            : undefined
        }
      >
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
          {note && <p className="mr-auto text-[12.5px] text-muted-foreground">{note}</p>}
          <AlertDialogCancel disabled={pending}>{t("sandboxes.confirm.cancel")}</AlertDialogCancel>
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
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
