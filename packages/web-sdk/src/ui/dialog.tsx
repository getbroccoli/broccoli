import * as React from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { cn } from "./class-names";

import { Button } from "./button";
import { X } from "@phosphor-icons/react";

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({ className, ...props }: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      // Nested in a panel or another dialog too, so what sits underneath fades.
      forceRender
      className={cn(
        "fixed inset-0 isolate z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className,
      )}
      {...props}
    />
  );
}

/** Three fixed widths, so dialogs of one kind match: a question, a form, a wide form or table. */
const DIALOG_WIDTHS = {
  s: "sm:max-w-[440px]",
  m: "sm:max-w-[560px]",
  l: "sm:max-w-[760px]",
} as const;

/** The frame every dialog shares: it scrolls as one, its header and footer strips and its close button stay. */
const DIALOG_FRAME =
  "fixed top-1/2 left-1/2 z-50 flex max-h-[86vh] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-xl bg-popover px-8 py-7 text-sm text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 *:shrink-0";
// Shown first and last in the DOM, so the first field gets focus. The margins put it in the corner
// and take back its own height and the gap below it.
const DIALOG_CLOSE = "sticky -top-3 z-30 order-first -mt-3 -mr-3 -mb-8 self-end";
// A dialog without a body keeps no empty band between its title and its buttons: its header meets
// its footer directly, so neither draws the strip line or the gap a body needs.
const HEADER_WITHOUT_BODY =
  "has-[+[data-slot=dialog-footer]]:mb-0 has-[+[data-slot=dialog-footer]]:border-b-0 has-[+[data-slot=alert-dialog-footer]]:mb-0 has-[+[data-slot=alert-dialog-footer]]:border-b-0";
const FOOTER_WITHOUT_BODY =
  "[[data-slot=dialog-header]+&]:mt-0 [[data-slot=dialog-header]+&]:border-t-0 [[data-slot=alert-dialog-header]+&]:mt-0 [[data-slot=alert-dialog-header]+&]:border-t-0";
const DIALOG_HEADER = `sticky -top-7 z-20 -mx-8 -mt-7 mb-3 border-b bg-popover px-8 py-5 wrap-anywhere group-data-[close]/dialog-content:pr-16 ${HEADER_WITHOUT_BODY}`;
const DIALOG_FOOTER = `sticky -bottom-7 z-20 -mx-8 -mb-7 mt-3 flex flex-wrap items-center justify-end gap-2 border-t bg-popover px-7 py-5 ${FOOTER_WITHOUT_BODY}`;
const DIALOG_TITLE = "font-heading text-[19px] leading-tight font-medium";

function DialogContent({
  className,
  children,
  closeLabel,
  size = "s",
  ...props
}: DialogPrimitive.Popup.Props & {
  /** Names the corner close button for screen readers; without it there is none. */
  closeLabel?: string;
  /** s: one question or a confirmation; m: a form; l: a wide form or a table. */
  size?: "s" | "m" | "l";
}) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        data-close={closeLabel ? "" : undefined}
        className={cn("group/dialog-content", DIALOG_FRAME, DIALOG_WIDTHS[size], className)}
        {...props}
      >
        {children}
        {closeLabel && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            render={<Button variant="ghost" className={DIALOG_CLOSE} size="icon-sm" />}
          >
            <X />
            <span className="sr-only">{closeLabel}</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2", DIALOG_HEADER, className)}
      {...props}
    />
  );
}

function DialogFooter({ className, children, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="dialog-footer" className={cn(DIALOG_FOOTER, className)} {...props}>
      {children}
    </div>
  );
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(DIALOG_TITLE, className)}
      {...props}
    />
  );
}

function DialogDescription({ className, ...props }: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

export {
  DIALOG_FOOTER,
  DIALOG_FRAME,
  DIALOG_HEADER,
  DIALOG_TITLE,
  DIALOG_WIDTHS,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
