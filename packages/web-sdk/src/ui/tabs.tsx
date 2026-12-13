import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { cn } from "./class-names";

/** How a tab strip looks: the underline of settings screens, or the segmented strip of a filter. */
type TabsVariant = "underline" | "segmented";

function Tabs({ className, ...props }: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      className={cn("flex flex-col gap-6", className)}
      {...props}
    />
  );
}

function TabsList({
  variant = "underline",
  className,
  ...props
}: TabsPrimitive.List.Props & { variant?: TabsVariant }) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={cn(
        variant === "segmented"
          ? "inline-flex h-8 max-w-full overflow-x-auto rounded-[10px] bg-muted p-[3px]"
          : "flex gap-6 border-b border-border",
        className,
      )}
      {...props}
    />
  );
}

function TabsTab({
  variant = "underline",
  className,
  ...props
}: TabsPrimitive.Tab.Props & { variant?: TabsVariant }) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-tab"
      className={cn(
        variant === "segmented"
          ? "shrink-0 rounded-lg px-1.5 text-sm font-medium whitespace-nowrap text-foreground transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 data-active:bg-background data-active:shadow-xs"
          : "-mb-px border-b-2 border-transparent pb-2 text-sm font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-ring/50 data-active:border-primary data-active:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

function TabsPanel({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-panel"
      className={cn("outline-none", className)}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsPanel, TabsTab };
