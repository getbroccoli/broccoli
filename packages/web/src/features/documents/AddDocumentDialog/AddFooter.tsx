import { Button, DialogClose, DialogFooter } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { submitText } from "./addText";

type Props = {
  several: boolean;
  /** How many of the files can be sent. */
  sendable: number;
  /** Which file is being added, from 1; 0 while nothing is sent. */
  position: number;
  /** Whether the open dialog already added a document, which Cancel would not take back. */
  added: boolean;
  canStop: boolean;
  onStop: () => void;
};

/** The dialog's buttons: Add, and Cancel, which is Stop while several files are being added. */
export function AddFooter({ several, sendable, position, added, canStop, onStop }: Props) {
  const adding = position > 0;
  return (
    <DialogFooter>
      {several && adding ? (
        <Button type="button" variant="ghost" disabled={!canStop} onClick={onStop}>
          {t("documents.add.stop")}
        </Button>
      ) : (
        <DialogClose render={<Button type="button" variant="ghost" disabled={adding} />}>
          {added ? t("documents.dialog.close") : t("documents.add.cancel")}
        </DialogClose>
      )}
      <Button type="submit" disabled={sendable === 0 || adding}>
        {several ? submitText(sendable, position) : t("documents.add.submit")}
      </Button>
    </DialogFooter>
  );
}
