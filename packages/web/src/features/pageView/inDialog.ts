import { createContext } from "react";

/**
 * Where a part sits in a Dialog, whose own Buttons save its form: its body, or its actions, whose
 * primary Button Enter presses; false on the page.
 */
export const InDialog = createContext<false | "body" | "actions">(false);
