import { listCount, type ListCountInput } from "./listCount";

type Props = ListCountInput & { compact?: boolean };

/** Compact counts keep the full description for screen readers. */
export function ListCount({ compact, ...input }: Props) {
  const count = listCount(input);
  return (
    <span
      role="status"
      className="text-[13px] whitespace-nowrap text-muted-foreground tabular-nums"
    >
      {compact ? (
        <>
          <span aria-hidden>{count.compact}</span>
          <span className="sr-only">{count.text}</span>
        </>
      ) : (
        count.text
      )}
    </span>
  );
}
