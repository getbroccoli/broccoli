import type { MenuItem } from "@getbroccoli/web-sdk/module";

import { extensionPoint } from "@/lib/modules";

/** Modules' items in the app menu, after the built-in ones. */
export const appMenuItems = extensionPoint<MenuItem[]>("the app menu");

/** Modules' items in the Settings menu, under Modules. */
export const settingsMenuItems = extensionPoint<MenuItem[]>("the Settings menu");
