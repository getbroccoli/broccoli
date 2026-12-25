import { StatusPill } from "@getbroccoli/web-sdk/ui";

/** The server's warning sentences, shown before submit and on a claim. */
export function WarningChips({ warnings }: { warnings: readonly { text: string }[] }) {
  if (warnings.length === 0) return null;
  return (
    <ul className="flex w-full min-w-0 max-w-full flex-wrap gap-1.5">
      {warnings.map((warning) => (
        <li key={warning.text} className="max-w-full min-w-0">
          <StatusPill
            tone="PENDING"
            className="max-w-full rounded-[10px] whitespace-normal text-left"
          >
            <span className="min-w-0">{warning.text}</span>
          </StatusPill>
        </li>
      ))}
    </ul>
  );
}
