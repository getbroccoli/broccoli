import { useLinkProps } from "@tanstack/react-router";
import { cn } from "@getbroccoli/web-sdk/ui";

import type { NavItem } from "./NavList";

type Props = {
  item: NavItem;
  /** The list's choice of the one active entry; without it the link follows the router. */
  active?: boolean;
};

/** A menu link, filled while its page is open. */
export function NavLink({
  item: { to, params, label, icon: Icon, count, countLabel, dotLabel },
  active,
}: Props) {
  const linkProps = useLinkProps({
    to,
    params,
    // Every page sits under `/`, so Today is active only on itself.
    activeOptions:
      active === undefined ? { exact: to === "/" } : { exact: true, includeSearch: false },
  });
  const shown = active ?? linkProps["aria-current"] === "page";
  return (
    <a
      {...linkProps}
      aria-current={shown ? "page" : undefined}
      data-status={shown ? "active" : undefined}
      className={cn(
        "flex h-8 items-center gap-2 rounded-md px-2 text-sm whitespace-nowrap transition-colors",
        shown ? "bg-foreground text-background" : "text-foreground/80 hover:bg-foreground/5",
      )}
    >
      {Icon && <Icon size={16} weight={shown ? "bold" : "regular"} />}
      <span className="flex-1 font-medium">{label}</span>
      {dotLabel && (
        <span className="relative">
          <span
            role="img"
            aria-label={dotLabel}
            className="block size-1.5 rounded-full bg-brand-light"
          />
        </span>
      )}
      {Boolean(count) && (
        <span
          aria-label={countLabel}
          className="min-w-5 rounded-full bg-foreground/10 px-1.5 text-center text-[11px] font-medium tabular-nums"
        >
          {count}
        </span>
      )}
    </a>
  );
}
