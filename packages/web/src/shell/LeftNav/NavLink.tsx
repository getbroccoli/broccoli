import { Link } from "@tanstack/react-router";

import type { NavItem } from "./NavList";

type Props = {
  item: NavItem;
  /** The list's choice of the one active entry; without it the link follows the router. */
  active?: boolean;
};

/** A menu link, filled while its page is open. */
export function NavLink({
  item: { to, params, label, icon: Icon, count, countLabel, dotLabel, besideDot },
  active,
}: Props) {
  return (
    <Link
      to={to}
      params={params}
      // Every page sits under `/`, so Today is active only on itself.
      activeOptions={
        active === undefined ? { exact: to === "/" } : { exact: true, includeSearch: false }
      }
      {...linkState(active)}
      className="flex h-8 items-center gap-2 rounded-md px-2 text-sm whitespace-nowrap transition-colors"
    >
      {({ isActive }) => {
        const shown = active ?? isActive;
        return (
          <>
            {Icon && <Icon size={16} weight={shown ? "bold" : "regular"} />}
            <span className="flex-1 font-medium">{label}</span>
            {dotLabel && (
              <span className="relative">
                <span
                  role="img"
                  aria-label={dotLabel}
                  className="block size-1.5 rounded-full bg-brand-light"
                />
                {!shown && besideDot}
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
          </>
        );
      }}
    </Link>
  );
}

const ACTIVE_CLASS = "bg-foreground text-background";
const INACTIVE_CLASS = "text-foreground/80 hover:bg-foreground/5";

/** The classes and current-page marker of one state; the list's choice overrides the router's. */
function linkState(active: boolean | undefined) {
  if (active === undefined) {
    return {
      activeProps: { className: ACTIVE_CLASS },
      inactiveProps: { className: INACTIVE_CLASS },
    };
  }
  const className = active ? ACTIVE_CLASS : INACTIVE_CLASS;
  const stateProps = active ? { className, "aria-current": "page" as const } : { className };
  return { activeProps: stateProps, inactiveProps: stateProps };
}
