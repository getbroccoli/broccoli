import { type Icon } from "@phosphor-icons/react";
import { type LinkProps } from "@tanstack/react-router";

import { NavLink } from "./NavLink";

export interface NavItem {
  /** Tells links apart where labels may repeat, such as a manual process's id; the label otherwise. */
  id?: string;
  to: LinkProps["to"];
  /** The path parameters `to` names, such as a manual process's module and key. */
  params?: LinkProps["params"];
  /** The address the entry opens, when its route and params do not spell it out, for choosing the one active entry. */
  path?: string;
  /** Other pages its page's tabs open, where the entry is active too. */
  tabPages?: readonly string[];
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
  /** The active entry's index in this list. Omit it to follow the router. */
  activeIndex?: number;
};

/** A labelled list of menu links. */
export function NavList({ label, items, activeIndex }: Props) {
  return (
    <nav aria-label={label} className="flex gap-0.5 md:flex-col">
      {items.map((item, index) => (
        <NavLink
          key={item.id ?? item.label}
          item={item}
          active={activeIndex === undefined ? undefined : index === activeIndex}
        />
      ))}
    </nav>
  );
}
