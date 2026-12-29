import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { isGmailAddress } from "./isGmailAddress";

type Props = {
  id: string;
  email: string;
  /** While true the email cannot be changed, such as while the account is created. */
  disabled: boolean;
  onChangeEmail: () => void;
};

/** Says what the owner's email is for, and suggests a work email in place of a Gmail address. */
export function OwnerEmailHint({ id, email, disabled, onChangeEmail }: Props) {
  const isGmail = isGmailAddress(email);

  return (
    <>
      <p id={id} aria-live="polite" className="text-sm text-muted-foreground">
        {t("setup.owner.emailHint")}
        {isGmail && ` ${t("setup.owner.gmailHint")}`}
      </p>
      {isGmail && (
        <Button
          type="button"
          variant="link"
          className="-ml-2.5 self-start underline"
          disabled={disabled}
          // Safari does not focus a clicked button, so the press would look like leaving the email.
          onMouseDown={(event) => event.preventDefault()}
          onClick={onChangeEmail}
        >
          {t("setup.owner.useWorkEmail")}
        </Button>
      )}
    </>
  );
}
