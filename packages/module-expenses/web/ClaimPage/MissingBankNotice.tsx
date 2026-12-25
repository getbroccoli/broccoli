import { Link } from "@getbroccoli/web-sdk/router";
import { Notice } from "@getbroccoli/web-sdk/ui";

import { t } from "../i18n";

/** Tells the employee that Finance cannot pay their claim by bank transfer yet, and where to fix it. */
export function MissingBankNotice({ employeeId }: { employeeId: string }) {
  return (
    <Notice className="mb-6">
      {t("claim.missingBank")}{" "}
      <Link
        to="/people/$employeeId"
        params={{ employeeId }}
        className="font-medium underline underline-offset-4"
      >
        {t("claim.addBank")}
      </Link>
    </Notice>
  );
}
