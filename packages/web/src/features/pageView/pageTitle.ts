import { createContext } from "react";

/** A page's title field, and the heading node the form that lists it draws the title into. */
export type PageTitleValue = { field: string; host: HTMLElement | null } | null;

/** The title field of the page a form sits on; null on a page without one. */
export const PageTitle = createContext<PageTitleValue>(null);
