import { type ComponentRenderProps, useStateStore } from "@json-render/react";
import { Button, Dialog, DialogContent, DialogFooter, DialogTitle } from "@getbroccoli/web-sdk/ui";
import { use, useEffect, useRef } from "react";

import { t } from "@/i18n";

import { InDialog } from "./inDialog";
import { PageCall } from "./pageCall";

type Props = { title: string; open?: boolean; form?: unknown };

/**
 * A form over the page while its `open` state is true: its children, why the last call was refused,
 * then Cancel and the `actions` slot's buttons. Closing puts its `form` state back as it was on
 * opening, and a call that succeeds while it is open closes it. While a call runs, it neither takes
 * input nor closes.
 */
export function DialogPart({ element, bindings, children, slots }: ComponentRenderProps<Props>) {
  const { title, open = false } = element.props;
  const openPath = bindings?.open;
  const formPath = bindings?.form;
  const { get, set } = useStateStore();
  const { busy, refusal, saves, takeRefusal } = use(PageCall);

  useEffect(() => {
    if (!open || !formPath) return;
    const before = get(formPath);
    return () => set(formPath, before);
  }, [open, formPath, get, set]);

  useEffect(() => (open ? takeRefusal() : undefined), [open, takeRefusal]);

  const seenSaves = useRef(saves);
  useEffect(() => {
    if (saves === seenSaves.current) return;
    seenSaves.current = saves;
    if (open && openPath) set(openPath, false);
  }, [saves, open, openPath, set]);

  const dismiss = () => {
    if (!busy && openPath) set(openPath, false);
  };
  return (
    <Dialog open={open} onOpenChange={(next) => !next && dismiss()}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-160"
        closeLabel={t("processes.page.dialogClose")}
      >
        <DialogTitle className="text-lg">{title}</DialogTitle>
        {/* A portal puts the dialog outside the page's fieldset, so it disables its own controls. */}
        <fieldset disabled={busy} className="contents">
          <div className="flex min-w-0 flex-col gap-4">
            <InDialog value>{children}</InDialog>
          </div>
          {refusal && (
            <p
              role="alert"
              className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
            >
              {refusal}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              size="lg"
              variant="outline"
              className="w-full sm:w-fit sm:px-4"
              onClick={dismiss}
            >
              {t("processes.page.dialogCancel")}
            </Button>
            {slots?.actions}
          </DialogFooter>
        </fieldset>
      </DialogContent>
    </Dialog>
  );
}
