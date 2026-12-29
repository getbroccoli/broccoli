import { t } from "../../copy";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../../ui";
import type { RecordAttachmentFile } from "./AttachmentFileRow";

type Props = {
  chosen: RecordAttachmentFile | null;
  deleting: boolean;
  onClose: () => void;
  onConfirm: () => void;
};

/** Confirms deleting one attachment, kept open while the delete runs. */
export function DeleteAttachmentDialog({ chosen, deleting, onClose, onConfirm }: Props) {
  return (
    <AlertDialog open={chosen !== null} onOpenChange={(open) => !open && !deleting && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("attachments.deleteTitle")}</AlertDialogTitle>
          <AlertDialogDescription>
            {chosen && t("attachments.deleteBody", { name: chosen.name })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>{t("attachments.deleteCancel")}</AlertDialogCancel>
          <AlertDialogAction disabled={deleting} onClick={onConfirm}>
            {t("attachments.delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
