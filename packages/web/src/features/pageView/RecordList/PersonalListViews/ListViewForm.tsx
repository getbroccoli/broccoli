import { Button, Input, Label } from "@getbroccoli/web-sdk/ui";
import { useId } from "react";

import { t } from "@/i18n";

import { MAX_LIST_VIEW_NAME_LENGTH } from "../personalListViews";
import type { ListViewFormState, usePersonalListViews } from "../usePersonalListViews";

type Props = {
  personal: ReturnType<typeof usePersonalListViews>;
  form: ListViewFormState;
};

/** The form that names a new view or renames the open one. */
export function ListViewForm({ personal, form }: Props) {
  const nameId = useId();
  const errorId = useId();
  const helpId = useId();
  const length = form.name.trim().length;
  const isNew = form.mode === "new";
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void personal.submitForm();
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={nameId}>{t("processes.list.viewName")}</Label>
        <Input
          id={nameId}
          className="h-11 md:h-8"
          value={form.name}
          maxLength={MAX_LIST_VIEW_NAME_LENGTH}
          aria-invalid={Boolean(form.error)}
          aria-describedby={form.error ? errorId : isNew ? helpId : undefined}
          autoFocus
          onFocus={(event) => event.currentTarget.select()}
          onChange={({ currentTarget }) => personal.setFormName(currentTarget.value)}
        />
        {form.error && (
          <p id={errorId} role="alert" className="text-xs text-destructive">
            {form.error}
          </p>
        )}
        {isNew && (
          <p id={helpId} className="text-xs text-muted-foreground">
            {t("processes.list.newViewHelp")}
          </p>
        )}
      </div>
      <div className="flex justify-end gap-2">
        <Button
          variant="ghost"
          size="sm"
          className="min-h-11 md:min-h-7"
          onClick={personal.closeForm}
          disabled={form.busy}
        >
          {t("processes.list.cancel")}
        </Button>
        <Button
          type="submit"
          size="sm"
          className="min-h-11 md:min-h-7"
          disabled={form.busy || length === 0 || length > MAX_LIST_VIEW_NAME_LENGTH}
        >
          {t(isNew ? "processes.list.create" : "processes.list.rename")}
        </Button>
      </div>
    </form>
  );
}
