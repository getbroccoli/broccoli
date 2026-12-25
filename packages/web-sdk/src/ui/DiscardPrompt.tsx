import { useBlocker } from "@tanstack/react-router";
import { useEffect } from "react";

import { t } from "../copy";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./alert-dialog";

type Changes = {
  count: number;
  /** The record they change. */
  name: string;
};

type Props = {
  /** A function is asked as the person leaves, for what changes without a render. */
  unsaved: boolean | (() => boolean);
  /** The changes are on their way, so leaving asks nothing; the browser still asks on reload. */
  saving?: boolean;
  /** Names what would be lost: "Discard 2 unsaved changes?". */
  changes?: Changes;
  /** Drops the changes, for a page that stays open where the person goes, such as on another tab. */
  onDiscard?: () => void;
};

/** Asks "Discard your changes?" before leaving a page with unsaved changes; the browser asks on reload. */
export function DiscardPrompt({ unsaved, saving = false, changes, onDiscard }: Props) {
  const isUnsaved = () => (typeof unsaved === "function" ? unsaved() : unsaved);
  const blocker = useBlocker({
    shouldBlockFn: () => isUnsaved() && !saving,
    enableBeforeUnload: isUnsaved,
    withResolver: true,
  });
  // A save can finish while the question is open; then there is nothing left to ask. Also as this
  // closes, so the page the person chose wins over the one a finished save goes to.
  useEffect(() => {
    const goOnOnceSaved = () => {
      if (blocker.status === "blocked" && !isUnsaved()) blocker.proceed();
    };
    goOnOnceSaved();
    return goOnOnceSaved;
  });
  return (
    <DiscardDialog
      open={blocker.status === "blocked"}
      changes={changes}
      onDiscard={() => {
        onDiscard?.();
        blocker.proceed?.();
      }}
      onKeepEditing={() => blocker.reset?.()}
    />
  );
}

/** The question itself, for changes dropped without leaving the page. */
export function DiscardDialog({
  open,
  changes,
  onDiscard,
  onKeepEditing,
}: {
  open: boolean;
  changes?: Changes;
  onDiscard: () => void;
  onKeepEditing: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={(nextOpen) => !nextOpen && onKeepEditing()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{titleOf(changes)}</AlertDialogTitle>
          <AlertDialogDescription>
            {changes ? t("discard.detailOf", { name: changes.name }) : t("discard.detail")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("discard.keepEditing")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onDiscard}>
            {t("discard.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function titleOf(changes: Changes | undefined): string {
  if (!changes) return t("discard.title");
  return changes.count === 1
    ? t("discard.titleOne")
    : t("discard.titleCount", { count: String(changes.count) });
}
