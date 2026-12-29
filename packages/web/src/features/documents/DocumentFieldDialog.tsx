import type { ReactNode } from "react";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = {
  title: string;
  submitLabel: string;
  loading: boolean;
  /** Holds the submit button back, such as while the place chosen is the current one. */
  unchanged?: boolean;
  /** A refusal no field holds, said above the buttons; a field's own refusal shows under it. */
  failure: string | null;
  onClose: () => void;
  onSubmit: () => void;
  /** The one field the dialog asks for, with its label and error. */
  children: ReactNode;
};

/** A dialog around one document field, mounted as it opens: its title, field, refusal and buttons. */
export function DocumentFieldDialog({
  title,
  submitLabel,
  loading,
  unchanged = false,
  failure,
  onClose,
  onSubmit,
  children,
}: Props) {
  return (
    <Dialog
      open
      onOpenChange={(nextOpen) => {
        if (!loading && !nextOpen) onClose();
      }}
    >
      <DialogContent closeLabel={t("documents.dialog.close")}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
          className="flex flex-col gap-4"
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          {children}
          {failure && (
            <p role="alert" className="text-sm text-destructive">
              {failure}
            </p>
          )}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="ghost" disabled={loading} />}>
              {t("documents.add.cancel")}
            </DialogClose>
            <Button type="submit" disabled={loading || unchanged}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
