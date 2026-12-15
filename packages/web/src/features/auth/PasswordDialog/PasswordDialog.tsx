import { useState, type RefObject } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { ChangePasswordForm } from "./ChangePasswordForm";
import { SetPasswordForm } from "./SetPasswordForm";

type Props = {
  mode: "set" | "change";
  /** The signed-in user's own address, for the Set flow. */
  email: string;
  /** Where focus returns after the dialog closes, such as the profile menu trigger. */
  returnFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
};

/** Sends a reset link when the user has no password, or changes their current password. */
export function PasswordDialog({ mode, email, returnFocusRef, onClose }: Props) {
  const [pending, setPending] = useState(false);
  const close = () => {
    if (!pending) onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        size="m"
        closeLabel={pending ? undefined : t("auth.password.close")}
        finalFocus={returnFocusRef}
        initialFocus={() =>
          document.getElementById(
            mode === "set" ? "set-password-submit" : "change-current-password",
          )
        }
      >
        <DialogHeader>
          <DialogTitle>
            {t(mode === "set" ? "auth.password.setTitle" : "auth.password.changeTitle")}
          </DialogTitle>
          <DialogDescription>
            {mode === "set"
              ? t("auth.password.setDescription", { email })
              : t("auth.password.changeDescription")}
          </DialogDescription>
        </DialogHeader>
        {mode === "set" ? (
          <SetPasswordForm
            email={email}
            pending={pending}
            onPendingChange={setPending}
            onClose={close}
          />
        ) : (
          <ChangePasswordForm onPendingChange={setPending} onClose={close} />
        )}
      </DialogContent>
    </Dialog>
  );
}
