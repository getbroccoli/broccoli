import { TableViews } from "@getbroccoli/web-sdk/ui";

import { t } from "../i18n";

type Props = {
  active: "to_pay" | "all" | "paid";
  toPayCount: number | undefined;
  onChange: (view: "to_pay" | "all" | "paid") => void;
};

/** To pay, All and Paid. To pay names how many are waiting. */
export function ClaimViews({ active, toPayCount, onChange }: Props) {
  return (
    <TableViews
      views={[
        {
          slug: "to_pay",
          name:
            toPayCount === undefined
              ? t("management.view.toPay")
              : t("management.view.toPayCount", { count: String(toPayCount) }),
        },
        { slug: "all", name: t("management.view.all") },
        { slug: "paid", name: t("management.view.paid") },
      ]}
      active={active}
      onChange={(slug) => onChange(slug === "all" || slug === "paid" ? slug : "to_pay")}
    />
  );
}
