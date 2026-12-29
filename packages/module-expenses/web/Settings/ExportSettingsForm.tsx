import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Button, FieldError, Input, Label } from "@getbroccoli/web-sdk/ui";
import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";

import {
  ExpenseExportSettingsDocument,
  type ExpenseExportSettingsQuery,
  SaveExpenseExportSettingsDocument,
} from "../__generated__/graphql";
import { failureText } from "../failureText";
import { t } from "../i18n";

type Settings = Omit<ExpenseExportSettingsQuery["expenseExportSettings"], "__typename">;

export type ExportSettingField = {
  name: keyof Settings;
  /** What to say when the API refuses the value. */
  refused: Parameters<typeof t>[0];
  digits?: boolean;
  /** Takes the whole row; others stand two to a row. */
  wide?: boolean;
};

type Props = {
  title: string;
  hint: string;
  fields: readonly ExportSettingField[];
  settings: Settings;
};

/** One group of export settings, saved together. An empty field clears its setting. */
export function ExportSettingsForm({ title, hint, fields, settings }: Props) {
  const id = useId();
  // Only what was typed since the last save, so other groups' saves show here at once.
  const [draft, setDraft] = useState<Partial<Record<keyof Settings, string>>>({});
  const [save, { loading, error, payloadError, reset }] = usePayloadMutation(
    SaveExpenseExportSettingsDocument,
    // The settings have no id, so the payload cannot update the cached query.
    { refetch: [ExpenseExportSettingsDocument] },
  );
  const refusals = payloadError && "fields" in payloadError ? payloadError.fields : [];
  const failure = refusals.length > 0 ? undefined : failureText({ payloadError, error });

  const valueOf = (name: keyof Settings) => draft[name] ?? shownSetting(name, settings[name]);
  const refusalText = ({ name, refused }: ExportSettingField) => {
    const refusal = refusals.find(({ field }) => field === name);
    if (!refusal) return undefined;
    return t(refusal.code === "required" ? "settings.exports.required" : refused);
  };
  const cancel = () => {
    setDraft({});
    reset();
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const input = Object.fromEntries(fields.map(({ name }) => [name, valueOf(name)]));
    try {
      await save({ variables: { input } });
      cancel();
      toast(t("settings.exports.saved"));
    } catch {
      // The form shows the failure.
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{hint}</p>
      </div>
      <div className="grid grid-cols-2 gap-4">
        {fields.map((field) => {
          const inputId = `${id}-${field.name}`;
          const refusal = refusalText(field);
          return (
            <div
              key={field.name}
              className={`flex flex-col gap-2 ${field.wide ? "col-span-2" : ""}`}
            >
              <Label htmlFor={inputId}>{t(`settings.exports.${field.name}`)}</Label>
              <Input
                id={inputId}
                inputMode={field.digits ? "numeric" : undefined}
                autoComplete="off"
                value={valueOf(field.name)}
                disabled={loading}
                aria-invalid={refusal !== undefined}
                aria-describedby={refusal ? `${inputId}-error` : undefined}
                onChange={(event) => setDraft({ ...draft, [field.name]: event.target.value })}
              />
              <FieldError id={`${inputId}-error`} message={refusal} />
            </div>
          );
        })}
      </div>
      {failure && (
        <p role="alert" className="text-sm text-destructive">
          {t("settings.exports.saveFailed", { message: failure })}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" disabled={loading} onClick={cancel}>
          {t("settings.expenses.cancel")}
        </Button>
        <Button type="submit" size="sm" disabled={loading}>
          {t("settings.expenses.save")}
        </Button>
      </div>
    </form>
  );
}

/** A sort code reads in pairs, the way banks print it. */
function shownSetting(name: keyof Settings, value: string | null): string {
  if (!value) return "";
  return name === "payFromSortCode" ? value.replace(/(\d{2})(\d{2})(\d{2})/, "$1-$2-$3") : value;
}
