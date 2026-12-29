import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { DocumentRow } from "./cache";
import { DocumentLabels } from "./DocumentLabels";

type Props = { document: DocumentRow; onClose: () => void };

/** Changes one document's labels, each saved as it is picked; a phone's rows have no labels column. */
export function DocumentLabelsDialog({ document, onClose }: Props) {
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent closeLabel={t("documents.dialog.close")}>
        <DialogHeader>
          <DialogTitle>{t("documents.labels.title", { name: document.name })}</DialogTitle>
        </DialogHeader>
        <DocumentLabels document={document} bordered />
        <DialogFooter>
          <DialogClose render={<Button type="button" />}>{t("documents.labels.done")}</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
