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
  children,
  ...props
}: TabsPrimitive.List.Props & { variant?: TabsVariant }) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={cn(
        variant === "segmented"
          ? "subtle-scrollbar relative isolate inline-flex min-h-8 max-w-full overflow-x-auto rounded-[10px] bg-muted p-[3px]"
          : "flex gap-6 border-b border-border",
        className,
      )}
      {...props}
    >
      {children}
      {variant === "segmented" && (
        <TabsPrimitive.Indicator
          data-slot="tabs-indicator"
          className="absolute top-(--active-tab-top) left-(--active-tab-left) -z-1 h-(--active-tab-height) w-(--active-tab-width) rounded-lg bg-background shadow-xs transition-[left,width] duration-200 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
        />
      )}
    </TabsPrimitive.List>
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
          ? "h-6.5 shrink-0 rounded-lg px-3 text-sm font-medium whitespace-nowrap text-foreground transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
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
