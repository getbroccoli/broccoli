import { cn } from "@getbroccoli/web-sdk/ui";

const BASE =
  "rounded-lg border border-input bg-background text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60";

export const SELECT_CLASS = cn(BASE, "h-9 w-full min-w-0 px-2");
export const TEXTAREA_CLASS = cn(BASE, "w-full px-3 py-2");
