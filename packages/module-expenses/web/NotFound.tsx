import { Link } from "@getbroccoli/web-sdk/router";

import { t } from "./i18n";

/** A page whose expense or claim is missing or hidden, with the way back to the list. */
export function NotFound({ text }: { text: string }) {
  return (
    <p className="text-sm text-muted-foreground">
      {text}{" "}
      <Link to="/expenses" className="font-medium text-foreground underline underline-offset-4">
        {t("expenses.backToList")}
      </Link>
    </p>
  );
}
