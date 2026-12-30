import { DiscardPrompt } from "@getbroccoli/web-sdk/ui";

import { t } from "./i18n";
import type { useAutosave } from "./useAutosave";

type Props = {
  save: Pick<ReturnType<typeof useAutosave>, "unsaved" | "unsavedFields" | "keepsOnLeaving">;
};

/** Asks before leaving a page with changes that can't be saved, and names the field when it is only one. */
export function UnsavedPrompt({ save: { unsaved, keepsOnLeaving, unsavedFields } }: Props) {
  const name = unsavedFields.length === 1 ? fieldLabel(unsavedFields[0]!) : undefined;
  return (
    <DiscardPrompt
      unsaved={unsaved}
      saving={keepsOnLeaving}
      changes={name === undefined ? undefined : { count: 1, name }}
    />
  );
}

/** The label of a field the person types in; undefined for one shown as several inputs. */
function fieldLabel(field: PropertyKey): string | undefined {
  switch (field) {
    case "merchant":
      return t("expense.merchant");
    case "spendDate":
      return t("expense.date");
    case "description":
      return t("expense.description");
    case "origin":
      return t("mileage.from");
    case "destination":
      return t("mileage.to");
    case "miles":
      return t("mileage.distance");
    case "passengers":
      return t("mileage.passengers");
    case "leaveAt":
      return t("perDiem.leave");
    case "returnAt":
      return t("perDiem.return");
  }
}
