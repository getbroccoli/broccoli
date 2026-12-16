import { Button, Input } from "@getbroccoli/web-sdk/ui";
import { useId } from "react";

import { t } from "@/i18n";

import type { ListViewFormState } from "../usePersonalListViews";

type Props = {
  form: ListViewFormState;
  onNameChange: (name: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
};

/** The New view and Rename view popover form. */
export function ListViewForm({ form, onNameChange, onSubmit, onCancel }: Props) {
  const errorId = useId();
  const trimmed = form.name.trim();
  const invalid = trimmed.length === 0 || trimmed.length > 60;
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <Input
        value={form.name}
        aria-label={t("processes.list.viewName")}
        aria-invalid={Boolean(form.error)}
        aria-describedby={form.error ? errorId : undefined}
        autoFocus
        onFocus={(event) => event.currentTarget.select()}
        onChange={({ currentTarget }) => onNameChange(currentTarget.value)}
      />
      {form.error && (
        <p id={errorId} role="alert" className="text-xs text-destructive">
          {form.error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-h-11 md:min-h-7"
          onClick={onCancel}
          disabled={form.busy}
        >
          {t("processes.list.cancel")}
        </Button>
        <Button
          type="submit"
          size="sm"
          className="min-h-11 md:min-h-7"
          disabled={form.busy || invalid}
        >
          {form.mode === "new" ? t("processes.list.create") : t("processes.list.rename")}
        </Button>
      </div>
    </form>
  );
}
