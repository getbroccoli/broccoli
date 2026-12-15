import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import { z } from "zod";
import { Button, DialogFooter, FieldError, Input, Label } from "@getbroccoli/web-sdk/ui";

import { NewPasswordField } from "@/features/setup";
import { t, type MessageKey } from "@/i18n";

import { changePassword, type ChangePasswordResult } from "../authApi";

type Props = {
  onBusyChange: (busy: boolean) => void;
  onClose: () => void;
};

const PASSWORD_LENGTH = { min: 8, max: 128 };

const changeSchema = z.object({
  currentPassword: z.string().min(1, t("auth.password.currentRequired")),
  newPassword: z
    .string()
    .min(PASSWORD_LENGTH.min, t("setup.owner.passwordHint"))
    .max(PASSWORD_LENGTH.max, t("setup.owner.passwordTooLong")),
});

const FAILURE_MESSAGES: Record<Exclude<ChangePasswordResult, "ok">, MessageKey> = {
  invalidCurrentPassword: "auth.password.wrongCurrent",
  tooManyAttempts: "auth.password.tooManyAttempts",
  failed: "auth.password.changeFailed",
};

/** Changes the signed-in user's password after checking the current one. */
export function ChangePasswordForm({ onBusyChange, onClose }: Props) {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<Exclude<ChangePasswordResult, "ok"> | null>(null);
  const [changed, setChanged] = useState(false);
  const form = useForm({
    defaultValues: { currentPassword: "", newPassword: "" },
    validators: { onSubmit: changeSchema },
    onSubmit: async ({ value }) => {
      setFailure(null);
      setPending(true);
      onBusyChange(true);
      try {
        const result = await changePassword(value.currentPassword, value.newPassword);
        if (result === "ok") {
          setChanged(true);
        } else {
          setFailure(result);
        }
      } catch {
        setFailure("failed");
      } finally {
        setPending(false);
        onBusyChange(false);
      }
    },
  });

  if (changed) {
    return (
      <>
        <p role="status" className="text-sm">
          {t("auth.password.changed")}
        </p>
        <DialogFooter>
          <Button onClick={onClose}>{t("auth.password.done")}</Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Field name="currentPassword">
        {(field) => (
          <div className="flex flex-col gap-2">
            <Label htmlFor="change-current-password">
              {t("auth.password.currentPassword")}
              <span aria-hidden className="text-destructive">
                *
              </span>
            </Label>
            <Input
              id="change-current-password"
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              required
              readOnly={pending}
              value={field.state.value}
              onChange={(event) => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
              aria-invalid={field.state.meta.errors.length > 0}
              aria-describedby={
                field.state.meta.errors.length > 0 ? "change-current-password-error" : undefined
              }
            />
            <FieldError
              id="change-current-password-error"
              message={field.state.meta.errors[0]?.message}
            />
          </div>
        )}
      </form.Field>
      <form.Field name="newPassword">
        {(field) => (
          <NewPasswordField
            id="change-new-password"
            label={t("auth.password.newPassword")}
            value={field.state.value}
            onChange={field.handleChange}
            onBlur={field.handleBlur}
            error={field.state.meta.errors[0]?.message}
            readOnly={pending}
          />
        )}
      </form.Field>
      {failure && (
        <p role="alert" className="text-sm text-destructive">
          {t(FAILURE_MESSAGES[failure])}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="ghost" disabled={pending} onClick={onClose}>
          {t("auth.password.cancel")}
        </Button>
        <Button type="submit" disabled={pending} focusableWhenDisabled>
          {pending ? t("auth.password.changePending") : t("auth.password.changeSubmit")}
        </Button>
      </DialogFooter>
    </form>
  );
}
