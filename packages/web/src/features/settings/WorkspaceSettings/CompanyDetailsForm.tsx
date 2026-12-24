import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Button, FieldError, Input, Label } from "@getbroccoli/web-sdk/ui";
import { type FormEvent, useRef, useState } from "react";
import { toast } from "sonner";

import { UpdateCompanyDocument } from "@/__generated__/graphql";
import { companyNameSchema, LogoField } from "@/features/company";
import { t } from "@/i18n";

type Props = {
  company: { id: string; name?: string | null; logoUrl?: string | null };
};

/** The logo saves as soon as it is chosen; the name saves with the button. */
export function CompanyDetailsForm({ company }: Props) {
  const [typed, setTyped] = useState<string | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const [invalid, setInvalid] = useState<string>();
  const [updateCompany, { loading, error, payloadError, reset }] =
    usePayloadMutation(UpdateCompanyDocument);
  const saved = company.name ?? "";
  const name = typed ?? saved;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = companyNameSchema.safeParse(name);
    if (!parsed.success) {
      setInvalid(parsed.error.issues[0]?.message);
      nameInput.current?.focus();
      return;
    }
    try {
      await updateCompany({ variables: { input: { name: parsed.data } } });
      setTyped(null);
      toast(t("settings.workspace.company.saved"));
    } catch {
      // The mutation hook provides the error shown below.
    }
  };

  return (
    <div className="flex flex-col gap-6 sm:flex-row">
      <LogoField
        companyId={company.id}
        logoUrl={company.logoUrl ?? null}
        onSaved={(change) =>
          toast(
            t(
              change === "changed"
                ? "settings.workspace.company.logoSaved"
                : "settings.workspace.company.logoRemoved",
            ),
          )
        }
      />
      <form
        noValidate
        onSubmit={(event) => void submit(event)}
        className="flex min-w-0 flex-1 flex-col gap-2"
      >
        <Label htmlFor="company-name">{t("company.name")}</Label>
        <div className="flex items-center gap-3">
          <Input
            ref={nameInput}
            id="company-name"
            name="organization"
            autoComplete="organization"
            readOnly={loading}
            className="h-9 min-w-0 flex-1"
            value={name}
            onChange={(event) => {
              setTyped(event.target.value);
              setInvalid(undefined);
              reset();
            }}
            aria-invalid={invalid !== undefined}
            aria-describedby={invalid ? "company-name-error" : undefined}
          />
          <Button type="submit" disabled={name.trim() === saved || loading}>
            {t("settings.workspace.company.save")}
          </Button>
        </div>
        <FieldError id="company-name-error" message={invalid} />
        {(error || payloadError) && (
          <p role="alert" className="text-sm text-destructive">
            {t("settings.workspace.company.failed")}
          </p>
        )}
      </form>
    </div>
  );
}
