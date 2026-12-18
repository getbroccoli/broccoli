import { StatusPill } from "@getbroccoli/web-sdk/ui";

/** The server's warning sentences, shown before submit and on a claim. */
export function WarningChips({ warnings }: { warnings: readonly { text: string }[] }) {
  if (warnings.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {warnings.map((warning) => (
        <li key={warning.text}>
          <StatusPill tone="PENDING">{warning.text}</StatusPill>
        </li>
      ))}
    </ul>
  );
}
