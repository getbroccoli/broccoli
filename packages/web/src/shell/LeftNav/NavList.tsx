import { type Icon } from "@phosphor-icons/react";
import { type LinkProps } from "@tanstack/react-router";
import { type ReactNode } from "react";

import { NavLink } from "./NavLink";

export interface NavItem {
  /** Tells links apart where labels may repeat, such as a manual process's id; the label otherwise. */
  id?: string;
  to: LinkProps["to"];
  /** The path parameters `to` names, such as a manual process's module and key. */
  params?: LinkProps["params"];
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

type Props = { label: string; items: NavItem[] };

/** A labelled list of menu links. */
export function NavList({ label, items }: Props) {
  return (
    <nav aria-label={label} className="flex gap-0.5 md:flex-col">
      {items.map((item) => (
        <NavLink key={item.id ?? item.label} item={item} />
      ))}
    </nav>
  );
}
