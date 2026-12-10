import type { PageSpec as Spec } from "@getbroccoli/web-sdk/pages";
import { createContext } from "react";

/** The page's parsed spec, for a part that reads its children's props, such as a Tabs its tabs' labels. */
export const PageSpec = createContext<Spec | null>(null);
