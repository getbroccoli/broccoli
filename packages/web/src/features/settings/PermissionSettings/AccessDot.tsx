import { cn } from "@getbroccoli/web-sdk/ui";

type Props = {
  /** Whether the row or item has access of its own: a filled dot when it has, a hollow ring when it has not. */
  hasAccess: boolean;
};

/** The dot beside a grid row or a list item, in one shade because custom scopes do not exist. */
export function AccessDot({ hasAccess }: Props) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-1.5 shrink-0 rounded-full",
        hasAccess ? "bg-primary" : "ring-1 ring-muted-foreground/50",
      )}
    />
  );
}
