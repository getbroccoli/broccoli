import type { MenuItem } from "@getbroccoli/web-sdk/module";

import { extensionPoint } from "@/lib/modules";

/** Modules' items in the app menu, after the built-in ones. */
export const appMenuItems = extensionPoint<MenuItem[]>("the app menu");

/** Modules' items in Settings' Areas menu, after Terms. */
export const settingsMenuItems = extensionPoint<MenuItem[]>("Settings' Areas menu");
