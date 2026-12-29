import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@getbroccoli/web-sdk/ui";
import type { FormEvent, ReactNode } from "react";

import { t } from "../i18n";

/** The shell the payment dialogs share: a titled form that stays open while it saves. */
export function ManagementDialog({
  size,
  title,
  loading,
  onClose,
  onSubmit,
  children,
}: {
  size: "s" | "m";
  title: string;
  loading: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent) => void | Promise<void>;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && !loading && onClose()}>
      <DialogContent size={size} closeLabel={t("management.close")}>
        <form onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle className="wrap-anywhere">{title}</DialogTitle>
          </DialogHeader>
          {children}
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Cancel, plus the action. A failure sits with the buttons, which stay in view in a long dialog. */
export function dialogActions({
  failure,
  onClose,
  loading,
  disabled,
  label,
  destructive = false,
}: {
  failure?: string;
  onClose: () => void;
  loading: boolean;
  disabled: boolean;
  label: string;
  destructive?: boolean;
}) {
  return (
    <DialogFooter>
      {failure && (
        <p role="alert" className="basis-full px-1 text-sm text-destructive">
          {failure}
        </p>
      )}
      <Button type="button" variant="ghost" onClick={onClose} disabled={loading}>
        {t("management.cancel")}
      </Button>
      <Button type="submit" variant={destructive ? "destructive" : "default"} disabled={disabled}>
        {label}
      </Button>
    </DialogFooter>
  );
}
