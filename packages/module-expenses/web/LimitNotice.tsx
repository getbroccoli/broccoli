import { Notice } from "@getbroccoli/web-sdk/ui";

/** What a category limit leaves of an expense: the amount in bold, then the limit's rule. */
export function LimitNotice({ text, name }: { text: string; name?: string }) {
  const [amount = "", ...rules] = text.split(/(?<=\.) /);
  return (
    <Notice>
      {name && <p className="wrap-anywhere">{name}</p>}
      <p className="font-medium">{amount}</p>
      <p>{rules.join(" ")}</p>
    </Notice>
  );
}
