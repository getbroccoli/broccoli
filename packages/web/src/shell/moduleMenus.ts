import { extensionPoint } from "@/lib/modules";

import type { NavItem } from "./LeftNav/NavList";

/** A module's item in a menu. */
export type MenuItem = Pick<NavItem, "to" | "label" | "icon">;

/** Modules' items in the app menu, after the built-in ones. */
export const appMenuItems = extensionPoint<MenuItem[]>("the app menu");

/** Modules' items in Settings' Areas menu, after Terms. */
export const settingsMenuItems = extensionPoint<MenuItem[]>("Settings' Areas menu");
