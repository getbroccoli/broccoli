import { ArrowRight } from "@phosphor-icons/react";
import { SetupStepForm, type SetupWidth } from "@getbroccoli/web-sdk/setup";
import { useForm, useStore } from "@tanstack/react-form";
import { useRef, useState, type ReactNode } from "react";
import { z } from "zod";
import { Button, FieldError, Input, Label } from "@getbroccoli/web-sdk/ui";

import { type SetupOwnerNameInput } from "@/__generated__/graphql";
import { t, type MessageKey } from "@/i18n";
import { useSessionChange } from "@/lib/useSessionChange";

import { NewPasswordField } from "./NewPasswordField";
import { PASSWORD_LENGTH, newPasswordSchema } from "./newPasswordSchema";
import { OwnerEmailHint } from "./OwnerEmailHint";
import { ownerEmailSchema } from "./ownerEmailSchema";
import { OwnerNameFields } from "./OwnerNameFields";
import { ownerNameGiven } from "./ownerName";
import {
  type OwnerSetupChoices,
  type OwnerSetupInvite,
  type SetupResult,
  setUpOwner,
} from "./setupApi";

const ownerSetupSchema = z.object({
  email: ownerEmailSchema,
  password: newPasswordSchema,
});

const FAILURE_MESSAGES: Record<Exclude<SetupResult, "ok" | "conflict">, MessageKey> = {
  invalidInput: "setup.owner.invalidInput",
  tooManyAttempts: "setup.owner.tooManyAttempts",
  failed: "setup.owner.failed",
};

type Props = {
  /** Shown above the fields. */
  intro?: ReactNode;
  /** Shown on the left of the footer, such as a way back out of setup's last step. */
  secondaryAction?: ReactNode;
  width?: SetupWidth;
  /** Pre-fills the email, such as the work email of the person the owner said they are. */
  defaultEmail?: string;
  /**
   * Runs with the email when the owner leaves its field, or submits with a new one: that submit
   * stops there, so the owner sees what the new email changes before creating the account.
   */
  onEmailEntered: (email: string) => void;
  /** Shown below the fields, such as the invites creating the account sends. */
  children?: ReactNode;
  /** What the owner chose on "Who uses Broccoli". */
  choices: OwnerSetupChoices;
  /** The owner's name when the approved import has no people; null when the import named them. */
  ownerName: SetupOwnerNameInput | null;
  onOwnerNameChange: (name: SetupOwnerNameInput) => void;
  /** Whether the choices are known, so the account may be created with them. */
  canSubmit: boolean;
  /** Runs once the account exists, with the invites it sent, before the owner enters the app. */
  onCreated: (invites: OwnerSetupInvite[]) => Promise<void>;
  /** Runs when the account was refused for its invite note, with the note's error codes. */
  onNoteRefused: (codes: string[]) => void;
  submitLabel: string;
};

/**
 * Creates the owner's account. On success the session changes, so routing sends the now
 * signed-in owner to Today. On a conflict, such as an owner created first, the
 * reload routes the visitor to wherever setup now is.
 */
export function OwnerSetupForm({
  intro,
  secondaryAction,
  width,
  defaultEmail = "",
  onEmailEntered,
  children,
  choices,
  ownerName,
  onOwnerNameChange,
  canSubmit,
  onCreated,
  onNoteRefused,
  submitLabel,
}: Props) {
  const emailInput = useRef<HTMLInputElement>(null);
  const enteredEmail = useRef(defaultEmail);
  const enterEmail = (email: string) => {
    enteredEmail.current = email;
    onEmailEntered(email);
  };
  const passwordInput = useRef<HTMLInputElement>(null);
  const [takenEmail, setTakenEmail] = useState<string | null>(null);
  const [failure, setFailure] = useState<MessageKey | null>(null);
  const [createAndReload, creating] = useSessionChange(async (email: string, password: string) => {
    setFailure(null);
    setTakenEmail(null);
    const { result, invites, fieldErrors } = await setUpOwner(email, password, {
      ...choices,
      ...(ownerName && ownerNameGiven(ownerName) ? { ownerName } : {}),
    });
    if (result === "ok") {
      await onCreated(invites);
      return true;
    }
    // On a conflict, setup moved on in another browser: reloading shows where.
    if (result === "conflict") {
      return true;
    }
    const noteCodes = fieldErrors.flatMap(({ field, code }) => (field === "note" ? [code] : []));
    if (noteCodes.length > 0) {
      onNoteRefused(noteCodes);
      return false;
    }
    if (fieldErrors.some(({ field, code }) => field === "email" && code === "taken")) {
      setTakenEmail(email.toLowerCase());
      emailInput.current?.focus();
      return false;
    }
    setFailure(FAILURE_MESSAGES[result]);
    passwordInput.current?.focus();
    return false;
  });

  const form = useForm({
    defaultValues: { email: defaultEmail, password: "" },
    validators: { onSubmit: ownerSetupSchema },
    onSubmit: ({ value }) => {
      // Pressing Enter in the email field doesn't leave it.
      if (value.email !== enteredEmail.current) {
        enterEmail(value.email);
        return;
      }
      return createAndReload(value.email, value.password);
    },
    // Focus takes a screen reader to the field and reads its error with it.
    onSubmitInvalid: ({ formApi }) => {
      const emailIsInvalid = (formApi.getFieldMeta("email")?.errors.length ?? 0) > 0;
      (emailIsInvalid ? emailInput : passwordInput).current?.focus();
    },
  });
  // The credentials stay as sent while the account is created.
  const isSubmitting = useStore(form.store, (state) => state.isSubmitting) || creating;
  const credentialsFilledIn = useStore(
    form.store,
    ({ values }) => values.email.trim() !== "" && values.password.length >= PASSWORD_LENGTH.min,
  );

  return (
    <SetupStepForm
      width={width}
      onSubmit={() => void form.handleSubmit()}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          {/* Leaving mid-submit would lose what creating the account answers, such as invite links. */}
          <fieldset disabled={isSubmitting} className="contents">
            {secondaryAction}
          </fieldset>
          <Button
            type="submit"
            size="lg"
            className="ml-auto h-10 gap-2 px-4"
            disabled={isSubmitting || !credentialsFilledIn || !canSubmit}
          >
            {isSubmitting ? t("setup.owner.submitting") : submitLabel}
            <ArrowRight weight="bold" aria-hidden />
          </Button>
        </div>
      }
    >
      {intro}
      {ownerName !== null && (
        <OwnerNameFields value={ownerName} onChange={onOwnerNameChange} readOnly={isSubmitting} />
      )}
      <form.Field name="email">
        {(field) => {
          const error =
            field.state.meta.errors[0]?.message ??
            (field.state.value.toLowerCase() === takenEmail
              ? t("setup.review.error.taken")
              : undefined);
          return (
            <div
              className="flex flex-col gap-2"
              onBlur={(event) => {
                // Moving to "Use a work email" is still editing the email.
                if (!event.currentTarget.contains(event.relatedTarget)) {
                  enterEmail(field.state.value);
                }
              }}
            >
              <Label htmlFor="owner-email">
                {t("setup.owner.email")}
                <span aria-hidden className="text-destructive">
                  *
                </span>
              </Label>
              <Input
                ref={emailInput}
                id="owner-email"
                name="username"
                type="email"
                autoComplete="username"
                required
                readOnly={isSubmitting}
                placeholder={t("setup.owner.emailPlaceholder")}
                className="h-12 rounded-xl bg-muted/30 px-4"
                value={field.state.value}
                onChange={(event) => field.handleChange(event.target.value)}
                onBlur={field.handleBlur}
                aria-invalid={error !== undefined}
                aria-describedby={error ? "owner-email-hint owner-email-error" : "owner-email-hint"}
              />
              <OwnerEmailHint
                id="owner-email-hint"
                email={field.state.value}
                disabled={isSubmitting}
                onChangeEmail={() => {
                  emailInput.current?.focus();
                  emailInput.current?.select();
                }}
              />
              <FieldError id="owner-email-error" message={error} />
            </div>
          );
        }}
      </form.Field>
      <form.Field name="password">
        {(field) => (
          <NewPasswordField
            id="owner-password"
            inputRef={passwordInput}
            readOnly={isSubmitting}
            value={field.state.value}
            onChange={field.handleChange}
            onBlur={field.handleBlur}
            error={field.state.meta.errors[0]?.message}
          />
        )}
      </form.Field>
      {children}
      {failure && (
        <p role="alert" className="text-sm text-destructive">
          {t(failure)}
        </p>
      )}
    </SetupStepForm>
  );
}
