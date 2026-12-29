import { X } from "@phosphor-icons/react";
import { type ReactNode, type RefObject, useState } from "react";

import { t } from "../copy";
import { Button } from "./button";
import { cn } from "./class-names";
import { DiscardDialog, DiscardPrompt } from "./DiscardPrompt";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "./sheet";
import { Skeleton } from "./skeleton";

type DrawerProps = {
  /** A change is on its way: the drawer stays open, so a refusal still shows. */
  busy?: boolean;
  /** Closing asks first. For a drawer without its own address; one with an address asks as it is left. */
  unsaved?: boolean;
  /** The record's own drawer replaces this one and takes focus, so focus does not go back to the page. */
  loading?: boolean;
  /** Focused on opening instead of the first control. */
  initialFocus?: RefObject<HTMLElement | null>;
  /** Such as `max-w-md` for a short form. */
  className?: string;
  onClose: () => void;
  children: ReactNode;
};

type DrawerHeaderProps = {
  icon: ReactNode;
  title: string;
  subtitle?: string | null;
  /** Switches Close off, as the drawer's own `busy` keeps it open. */
  busy?: boolean;
};

type DrawerFormProps = DrawerProps &
  DrawerHeaderProps & {
    canSave: boolean;
    /** What saving will do, beside the buttons. */
    note?: string | null;
    /** Such as Delete, at the start of the footer. */
    actions?: ReactNode;
    onSave: () => void;
  };

type DrawerPlaceholderProps = {
  loading: boolean;
  /** Why there is nothing to show, once loading ended. */
  message: string;
  /** Only when loading failed. */
  onRetry?: (() => void) | undefined;
  /** A way on, such as a link back to the list. */
  children?: ReactNode;
};

/** A record to add or change over its list: its fields, with Cancel and Save below them. */
export function DrawerForm({
  icon,
  title,
  subtitle,
  canSave,
  note,
  actions,
  onSave,
  children,
  ...drawer
}: DrawerFormProps) {
  return (
    <Drawer {...drawer}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSave();
        }}
        className="flex min-h-0 flex-1 flex-col"
      >
        <DrawerHeader icon={icon} title={title} subtitle={subtitle} busy={drawer.busy} />
        <div className="subtle-scrollbar flex flex-1 flex-col gap-7 overflow-y-auto px-6 py-6">
          {children}
        </div>
        <footer className="flex flex-wrap items-center gap-3 border-t border-border px-6 py-3 max-md:sticky max-md:bottom-0 max-md:bg-background">
          {actions}
          {note !== undefined && (
            <p role="status" className="min-w-0 flex-[1_1_16rem] text-sm text-muted-foreground">
              {note}
            </p>
          )}
          <div className="ml-auto flex gap-3">
            <SheetClose render={<Button type="button" variant="outline" disabled={drawer.busy} />}>
              {t("drawer.cancel")}
            </SheetClose>
            <Button type="submit" disabled={drawer.busy || !canSave}>
              {t("drawer.save")}
            </Button>
          </div>
        </footer>
      </form>
    </Drawer>
  );
}

/** A panel over the list it was opened from, full screen on a phone. */
export function Drawer({
  busy = false,
  unsaved = false,
  loading = false,
  initialFocus,
  className,
  onClose,
  children,
}: DrawerProps) {
  const [asking, setAsking] = useState(false);
  const close = () => {
    if (busy) return;
    if (unsaved) setAsking(true);
    else onClose();
  };
  return (
    <Sheet open onOpenChange={(open) => !open && close()}>
      <SheetContent
        aria-describedby={undefined}
        initialFocus={initialFocus}
        finalFocus={!loading}
        className={cn(
          className,
          "max-md:inset-0 max-md:w-full max-md:max-w-none max-md:rounded-none max-md:border-0",
        )}
      >
        {children}
        <DiscardDialog open={asking} onDiscard={onClose} onKeepEditing={() => setAsking(false)} />
        {unsaved && <DiscardPrompt unsaved saving={busy} />}
      </SheetContent>
    </Sheet>
  );
}

/** The drawer's top line: the record's icon, name and a line about it, and Close. */
export function DrawerHeader({ icon, title, subtitle, busy = false }: DrawerHeaderProps) {
  return (
    <header className="flex items-center gap-4 border-b border-border px-6 py-5">
      <span
        aria-hidden
        className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <SheetTitle className="truncate">{title}</SheetTitle>
        {subtitle && <p className="truncate text-[13px] text-muted-foreground">{subtitle}</p>}
      </div>
      <CloseButton disabled={busy} />
    </header>
  );
}

/** A drawer whose record is loading, failed to load or is gone. */
export function DrawerPlaceholder({ loading, message, onRetry, children }: DrawerPlaceholderProps) {
  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-center justify-between gap-4">
        <SheetTitle className="text-base">
          {loading ? <Skeleton className="h-6 w-48" /> : message}
        </SheetTitle>
        <CloseButton />
      </div>
      {!loading && onRetry && (
        <Button variant="outline" size="sm" className="self-start" onClick={onRetry}>
          {t("drawer.retry")}
        </Button>
      )}
      {loading ? <Skeleton className="h-40 w-full" /> : children}
    </div>
  );
}

function CloseButton({ disabled = false }: { disabled?: boolean }) {
  return (
    <SheetClose
      render={
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t("drawer.close")}
          disabled={disabled}
        />
      }
    >
      <X />
    </SheetClose>
  );
}
