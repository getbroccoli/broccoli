import { createContext } from "react";

/** Mounting a shown menu item lets the menu know it has a reason to show its trigger. */
export const InMenu = createContext<((item: HTMLElement | null) => void | (() => void)) | null>(
  null,
);
