import { Link } from "@tanstack/react-router";
import { buttonVariants, cn } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

type Props = {
  recordType: string;
  className?: string;
};

/** Opens the add drawer for the record whose fields the page shows. */
export function AddFieldButton({ recordType, className }: Props) {
  return (
    <Link
      to="/settings/custom-fields/new"
      search={{ record: recordType }}
      className={cn(buttonVariants({ variant: "outline" }), className)}
    >
      {t("settings.customFields.addField")}
    </Link>
  );
}
