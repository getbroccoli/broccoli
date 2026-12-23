import { Info } from "@phosphor-icons/react";

/** What a category limit leaves of an expense: the amount in bold, then the limit's rule. */
export function LimitNotice({ text, name }: { text: string; name?: string }) {
  const [amount = "", ...rules] = text.split(/(?<=\.) /);
  return (
    <div
      role="status"
      className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
    >
      <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">
        {name && <p className="wrap-anywhere">{name}</p>}
        <p className="font-medium">{amount}</p>
        <p>{rules.join(" ")}</p>
      </div>
    </div>
  );
}
