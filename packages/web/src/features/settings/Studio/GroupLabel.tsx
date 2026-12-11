type Props = { children: string };

/** A small uppercase heading over a group. */
export function GroupLabel({ children }: Props) {
  return (
    <p className="mb-2.5 text-[11px] font-semibold tracking-[.06em] text-muted-foreground uppercase">
      {children}
    </p>
  );
}
