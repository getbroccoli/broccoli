import { useQuery } from "@apollo/client/react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { WorkspaceMenuDocument } from "@getbroccoli/web-sdk/graphql";
import { Button, FieldError, Input, Label, Skeleton } from "@getbroccoli/web-sdk/ui";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { UpdateCompanyDocument } from "@/__generated__/graphql";
import { companyNameSchema, LogoField } from "@/features/company";
import { t } from "@/i18n";

/** The Settings page's Company card: the name and logo first chosen in setup. */
export function CompanyDetailsSettings() {
  const { data, error, refetch } = useQuery(WorkspaceMenuDocument);

  return (
    <section
      aria-labelledby="company-details-title"
      className="flex flex-col gap-3 rounded-xl border p-4"
    >
      <h3 id="company-details-title" className="text-sm font-semibold">
        {t("settings.workspace.company.title")}
      </h3>
      <p className="text-sm text-muted-foreground">{t("settings.workspace.company.description")}</p>
      {data ? (
        <CompanyDetailsForm company={data.company} />
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm text-destructive">{t("settings.workspace.company.loadFailed")}</p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
            {t("settings.workspace.company.retry")}
          </Button>
        </div>
      ) : (
        <Skeleton className="h-36 rounded-lg" />
      )}
    </section>
  );
}

interface CompanyDetailsFormProps {
  company: { id: string; name?: string | null; logoUrl?: string | null };
}

/** The logo saves as soon as it is chosen; the name saves with the button. */
function CompanyDetailsForm({ company }: CompanyDetailsFormProps) {
  const [typed, setTyped] = useState<string | null>(null);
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
      <LogoField companyId={company.id} logoUrl={company.logoUrl ?? null} />
      <form
        noValidate
        onSubmit={(event) => void submit(event)}
        className="flex min-w-0 flex-1 flex-col gap-2"
      >
        <Label htmlFor="company-name">{t("company.name")}</Label>
        <div className="flex items-center gap-3">
          <Input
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
