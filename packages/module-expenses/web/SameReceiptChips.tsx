import { Link } from "@getbroccoli/web-sdk/router";
import { StatusPill } from "@getbroccoli/web-sdk/ui";

type SameReceipt = { text: string; claimId: string };

type Props = { sameReceipts: readonly SameReceipt[] };

/** Warns that someone else claimed the same receipt; each chip opens their claim. */
export function SameReceiptChips({ sameReceipts }: Props) {
  if (sameReceipts.length === 0) return null;
  const byClaim = new Map(sameReceipts.map((same) => [same.claimId, same]));
  return (
    <ul className="mt-1 flex w-full min-w-0 max-w-full flex-wrap gap-1.5">
      {[...byClaim.values()].map(({ claimId, text }) => (
        <li key={claimId} className="max-w-full min-w-0">
          <Link
            to="/expenses/claims/$claimId"
            params={{ claimId }}
            onClick={(event) => event.stopPropagation()}
          >
            <StatusPill
              tone="PENDING"
              className="max-w-full rounded-[10px] text-left whitespace-normal underline underline-offset-2"
            >
              <span className="min-w-0 wrap-anywhere">{text}</span>
            </StatusPill>
          </Link>
        </li>
      ))}
    </ul>
  );
}
