import { createContext, type ReactNode } from "react";

/** What a page shows under its header, such as why its last action was refused; nothing by default. */
export const PageNotice = createContext<ReactNode>(null);
