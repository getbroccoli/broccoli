import { Link } from "@getbroccoli/web-sdk/router";
import { Info } from "@phosphor-icons/react";

import { t } from "../i18n";

/** Tells the employee that Finance cannot pay their claim by bank transfer yet, and where to fix it. */
export function MissingBankNotice({ employeeId }: { employeeId: string }) {
  return (
    <div
      role="status"
      className="mb-6 flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
    >
      <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
      <p>
        {t("claim.missingBank")}{" "}
        <Link
          to="/people/$employeeId"
          params={{ employeeId }}
          className="font-medium underline underline-offset-4"
        >
          {t("claim.addBank")}
        </Link>
      </p>
    </div>
  );
}
