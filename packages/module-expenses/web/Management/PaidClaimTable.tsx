import { formatMoneyValue } from "@getbroccoli/web-sdk/format";

import { type Money, subtotalsText } from "../expenseText";
import { t } from "../i18n";

type ClaimLine = {
  id: string;
  title: string;
  employeeName: string;
  total: Money;
};

type Props = { claims: readonly ClaimLine[] };

/** The claims in a Mark paid dialog, with their total. */
export function PaidClaimTable({ claims }: Props) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border text-sm">
      <table className="w-full">
        <thead className="text-left text-[11px] tracking-wide text-muted-foreground uppercase">
          <tr className="border-b border-border">
            <th className="px-3 py-2 font-medium">{t("expenses.column.claim")}</th>
            <th className="px-3 py-2 font-medium">{t("management.column.employee")}</th>
            <th className="px-3 py-2 text-right font-medium">{t("expenses.column.total")}</th>
          </tr>
        </thead>
        <tbody>
          {claims.map((claim) => (
            <tr key={claim.id} className="border-b border-border">
              <td className="px-3 py-2 wrap-anywhere">{claim.title}</td>
              <td className="px-3 py-2">{claim.employeeName}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatMoneyValue(claim.total)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td className="px-3 py-2 font-medium" colSpan={2}>
              {claims.length === 1
                ? t("management.claimsCountOne")
                : t("management.claimsCount", { count: String(claims.length) })}
            </td>
            <td className="px-3 py-2 text-right font-medium tabular-nums">
              {subtotalsText(claims.map(({ total }) => total))}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
