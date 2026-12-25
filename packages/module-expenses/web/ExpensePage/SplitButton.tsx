import { Button } from "@getbroccoli/web-sdk/ui";
import { t } from "../i18n";

type Props = { onClick: () => void };

/** Divides the expense into two lines. */
export function SplitButton({ onClick }: Props) {
  return (
    <Button type="button" variant="outline" size="sm" className="w-fit" onClick={onClick}>
      {t("expense.split")}
    </Button>
  );
}
