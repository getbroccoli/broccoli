import { Activity, type ReactNode, useState } from "react";
import { cn, TabsPanel } from "@getbroccoli/web-sdk/ui";

type Props = {
  value: string;
  shown: string;
  className?: string;
  children: ReactNode;
};

/** A tab's panel that mounts on its first visit and then stays, so switching back neither reloads nor redraws it. */
export function VisitedPanel({ value, shown, className, children }: Props) {
  const [visited, setVisited] = useState(value === shown);
  if (!visited && value === shown) setVisited(true);
  return (
    <TabsPanel
      value={value}
      keepMounted
      className={cn("subtle-scrollbar flex-1 overflow-y-auto px-6 py-6", className)}
    >
      {/* Hidden, it pauses its queries and hides its dialogs, which render outside the panel. */}
      {visited && <Activity mode={value === shown ? "visible" : "hidden"}>{children}</Activity>}
    </TabsPanel>
  );
}
