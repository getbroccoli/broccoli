import { type Icon } from "@phosphor-icons/react";
import { type LinkProps } from "@tanstack/react-router";

import { activeIndexOf } from "./activeMenuPath";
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
}

type Props = {
  label: string;
  items: NavItem[];
  /** The current address, when the list picks its one active entry; without it each link follows the router. */
  activePath?: string;
  /** The entries of the other lists that share this address, so only one entry across them is active. */
  otherItems?: NavItem[];
};

/** A labelled list of menu links. */
export function NavList({ label, items, activePath, otherItems }: Props) {
  const activeIndex = activeIndexOf(items, activePath, otherItems);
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
