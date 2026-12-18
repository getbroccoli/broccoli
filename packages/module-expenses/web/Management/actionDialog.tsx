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
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          {children}
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Cancel, plus the action. A failure sits above the buttons. */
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
    <>
      {failure && <p className="text-sm text-destructive">{failure}</p>}
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose} disabled={loading}>
          {t("management.cancel")}
        </Button>
        <Button type="submit" variant={destructive ? "destructive" : "default"} disabled={disabled}>
          {label}
        </Button>
      </DialogFooter>
    </>
  );
}
