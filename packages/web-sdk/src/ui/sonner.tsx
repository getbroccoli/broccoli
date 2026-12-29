import { Toaster as Sonner, type ToasterProps } from "sonner";
import {
  CircleAlertIcon,
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  TriangleAlertIcon,
} from "lucide-react";

/** Toasts as one light pill, top centre, clear of the sticky header's title and tabs. */
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="system"
      className="toaster group"
      position="top-center"
      offset={12}
      // Sonner shifts its list by a phone's side offset, which would push the centred pill off the edge.
      mobileOffset={{ top: 12, left: 0, right: 0 }}
      duration={4000}
      gap={8}
      icons={{
        success: <CircleCheckIcon className="size-4 text-brand" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <CircleAlertIcon className="size-4 text-destructive" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      // Sonner sets the system font on its list; toasts use the app's.
      style={{ fontFamily: "var(--font-sans)" }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "inset-x-0 mx-auto flex min-h-10 w-max! max-w-[calc(100vw-2rem)] items-center gap-2 rounded-[10px] border bg-background py-2 pr-2 pl-3 text-foreground shadow-[0_4px_12px_rgba(0,0,0,0.08)]",
          error: "border-destructive/30",
          title: "text-[13.5px] leading-5 font-medium",
          description: "text-xs text-muted-foreground",
          icon: "flex size-4 shrink-0",
          actionButton:
            "ml-1 h-7 shrink-0 rounded-md bg-muted px-2.5 text-[13px] font-semibold text-foreground hover:bg-muted/70",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
