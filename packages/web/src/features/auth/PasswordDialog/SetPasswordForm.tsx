import { useState } from "react";
import { Button, DialogFooter } from "@getbroccoli/web-sdk/ui";

import { t, type MessageKey } from "@/i18n";

import { requestPasswordReset, type PasswordResetRequestResult } from "../authApi";

type Props = {
  email: string;
  onBusyChange: (busy: boolean) => void;
  onClose: () => void;
};

type Status = "idle" | "sending" | "sent" | Exclude<PasswordResetRequestResult, "ok">;

const FAILURE_MESSAGES: Record<Exclude<PasswordResetRequestResult, "ok">, MessageKey> = {
  tooManyAttempts: "auth.password.tooManyAttempts",
  failed: "auth.password.setFailed",
};

/** Sends the reset link to the signed-in user's own address, then confirms where it went. */
export function SetPasswordForm({ email, onBusyChange, onClose }: Props) {
  const [status, setStatus] = useState<Status>("idle");
  const sending = status === "sending";

  async function sendLink() {
    setStatus("sending");
    onBusyChange(true);
    try {
      const result = await requestPasswordReset(email);
      setStatus(result === "ok" ? "sent" : result);
    } catch {
      setStatus("failed");
    } finally {
      onBusyChange(false);
    }
  }

  if (status === "sent") {
    return (
      <>
        <p role="status" className="text-sm">
          {t("auth.password.setSent", { email })}
        </p>
        <DialogFooter>
          <Button onClick={onClose}>{t("auth.password.done")}</Button>
        </DialogFooter>
      </>
    );
  }

  const failed = status === "tooManyAttempts" || status === "failed";
  return (
    <>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {t(FAILURE_MESSAGES[status])}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="ghost" disabled={sending} onClick={onClose}>
          {t("auth.password.cancel")}
        </Button>
        <Button
          type="button"
          disabled={sending}
          focusableWhenDisabled
          onClick={() => void sendLink()}
        >
          {sending ? t("auth.password.setPending") : t("auth.password.setSubmit")}
        </Button>
      </DialogFooter>
    </>
  );
}
