import { createContext } from "react";

/**
 * The app page a record list sits on: its module and its declared pattern, so one saved view covers
 * every address that pattern matches.
 */
export type PageScope = { moduleId: string; path: string };

/** Null outside an app page, such as a process page, whose lists have one address each. */
export const PageScopeContext = createContext<PageScope | null>(null);
