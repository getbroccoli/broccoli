import { type Icon } from "@phosphor-icons/react";
import { type LinkProps } from "@tanstack/react-router";
import { type ReactNode } from "react";

import { activeMenuPath } from "./activeMenuPath";
import { NavLink } from "./NavLink";

export interface NavItem {
  /** Tells links apart where labels may repeat, such as a manual process's id; the label otherwise. */
  id?: string;
  to: LinkProps["to"];
  /** The path parameters `to` names, such as a manual process's module and key. */
  params?: LinkProps["params"];
  /** The address the entry opens, when its route and params do not spell it out, for choosing the one active entry. */
  path?: string;
  label: string;
  icon?: Icon;
  /** A count beside the label, such as the tasks that need you; hidden at 0. */
  count?: number;
  /** What the count means, for screen readers. */
  countLabel?: string;
  /** A green dot beside the label, named this for screen readers; none when unset. */
  dotLabel?: string;
  /** Shown at the dot while another page is open, such as what the agent just did. */
  besideDot?: ReactNode;
}

type Props = {
  label: string;
  items: NavItem[];
  /** The current address, when the list picks its one active entry; without it each link follows the router. */
  activePath?: string;
};

/** A labelled list of menu links. */
export function NavList({ label, items, activePath }: Props) {
  const activeIndex = activeIndexOf(items, activePath);
  return (
    <nav aria-label={label} className="flex gap-0.5 md:flex-col">
      {items.map((item, index) => (
        <NavLink
          key={item.id ?? item.label}
          item={item}
          active={activePath === undefined ? undefined : index === activeIndex}
        />
      ))}
    </nav>
  );
}

/** The index of the first entry whose address the path belongs to, or -1 for none. */
function activeIndexOf(items: readonly NavItem[], activePath: string | undefined): number {
  if (activePath === undefined) return -1;
  const destinations = items.flatMap((item) => destinationOf(item) ?? []);
  const winner = activeMenuPath(activePath, destinations);
  return winner === null ? -1 : items.findIndex((item) => destinationOf(item) === winner);
}

/** The address an entry opens. */
function destinationOf(item: NavItem): string | null {
  return item.path ?? (typeof item.to === "string" ? item.to : null);
}
