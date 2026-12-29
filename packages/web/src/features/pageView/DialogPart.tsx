import { type ComponentRenderProps, useStateStore } from "@json-render/react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@getbroccoli/web-sdk/ui";
import { use, useEffect, useLayoutEffect, useRef } from "react";

import { t } from "@/i18n";

import { BulkDialogs, ClearBulkSelection } from "./bulkAction";
import { InDialog } from "./inDialog";
import { menuTriggerOf } from "./menuTriggerOf";
import { DialogForm, PageCall } from "./pageCall";

type Props = { title: string; open?: boolean; form?: unknown };

/**
 * A form over the page while its `open` state is true: its children, why the last call was refused,
 * then Cancel and the `actions` slot's buttons; Enter in a field presses its first primary action.
 * Closing puts its `form` state back as it was on opening, and a call that succeeds while it is
 * open closes it. While a call runs, it neither takes input nor closes.
 */
export function DialogPart({ element, bindings, children, slots }: ComponentRenderProps<Props>) {
  const { title, open = false } = element.props;
  const openPath = bindings?.open;
  const formPath = bindings?.form;
  const { get, set } = useStateStore();
  const { busy, refusal, saves, takeRefusal } = use(PageCall);
  const bulkDialogs = use(BulkDialogs);
  useEffect(() => {
    if (!open && openPath) bulkDialogs?.delete(openPath);
  }, [bulkDialogs, open, openPath]);
  const restoreDraft = useRef<() => void>(undefined);
  const clearPicked = openPath
    ? () => {
        const clear = bulkDialogs?.get(openPath);
        if (!clear) return;
        const restore = restoreDraft.current;
        restoreDraft.current = undefined;
        // The restored draft may also contain the picks.
        restore?.();
        clear();
      }
    : null;

  useEffect(() => {
    if (!open || !formPath) return;
    const before = get(formPath);
    restoreDraft.current = () => set(formPath, before);
    return () => {
      const restore = restoreDraft.current;
      restoreDraft.current = undefined;
      restore?.();
    };
  }, [open, formPath, get, set]);

  useEffect(() => (open ? takeRefusal() : undefined), [open, takeRefusal]);

  // A menu's item is gone when the dialog closes, so the menu's button, found on opening, takes focus.
  const opener = useRef<HTMLElement | null>(null);
  const closedBySave = useRef(false);
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (open) opener.current = menuTriggerOf(focused) ?? (focused as HTMLElement | null);
  }, [open]);
  // A save closes the dialog while the page behind is still disabled, so its focus returns after.
  useLayoutEffect(() => {
    if (busy || !closedBySave.current) return;
    closedBySave.current = false;
    if (document.activeElement === document.body) opener.current?.focus();
  }, [busy]);

  const seenSaves = useRef(saves);
  useEffect(() => {
    if (saves === seenSaves.current) return;
    seenSaves.current = saves;
    if (!open || !openPath) return;
    closedBySave.current = true;
    set(openPath, false);
  }, [saves, open, openPath, set]);

  const dismiss = () => {
    if (!busy && openPath) set(openPath, false);
  };
  return (
    <DialogForm value={formPath}>
      <Dialog open={open} onOpenChange={(next) => !next && dismiss()}>
        <DialogContent
          closeLabel={t("processes.page.dialogClose")}
          finalFocus={() => opener.current ?? true}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          {/* A portal puts the dialog outside the page's fieldset, so it disables its own controls. */}
          <form onSubmit={(event) => event.preventDefault()} className="contents">
            <ClearBulkSelection value={clearPicked}>
              <fieldset disabled={busy} className="contents">
                <InDialog value="body">
                  <div className="flex min-w-0 flex-col gap-4">{children}</div>
                </InDialog>
                {refusal && (
                  <p
                    role="alert"
                    className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
                  >
                    {refusal}
                  </p>
                )}
                <DialogFooter>
                  <Button type="button" variant="ghost" onClick={dismiss}>
                    {t("processes.page.dialogCancel")}
                  </Button>
                  <InDialog value="actions">{slots?.actions}</InDialog>
                </DialogFooter>
              </fieldset>
            </ClearBulkSelection>
          </form>
        </DialogContent>
      </Dialog>
    </DialogForm>
  );
}
