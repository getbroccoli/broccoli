import { skipToken, useQuery } from "@apollo/client/react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@getbroccoli/web-sdk/ui";

import { StudioPreviewDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { TIME } from "./moment";
import { useOpenPreview } from "./useOpenPreview";
import type { PublishValues } from "./useStudioPublish";

type Props = {
  /** The values the owner tried; null keeps the dialog closed. */
  tried: PublishValues | null;
  onClose: () => void;
};

/** Why Publish stopped: the preview changed since the card was read. */
export function PreviewChangedDialog({ tried, onClose }: Props) {
  const opened = useOpenPreview();
  const { data, error } = useQuery(
    StudioPreviewDocument,
    // A preview the server computes for this moment, never kept.
    tried ? { fetchPolicy: "no-cache" } : skipToken,
  );
  const preview = data?.sandboxes.preview;
  const now = preview
    ? t("studio.changed.value", {
        version: preview.version ?? "",
        time: TIME.format(new Date(preview.readyAt ?? preview.sandbox.lastUsedAt)),
      })
    : null;

  return (
    <Dialog open={tried !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("studio.changed.title")}</DialogTitle>
        </DialogHeader>
        <dl className="divide-y rounded-xl border text-sm">
          <div className="flex items-center justify-between gap-3 px-3 py-2">
            <dt className="text-muted-foreground">{t("studio.changed.tried")}</dt>
            <dd>
              {tried && t("studio.changed.value", { version: tried.version, time: tried.time })}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 px-3 py-2">
            <dt className="text-muted-foreground">{t("studio.changed.now")}</dt>
            <dd>{now ?? "…"}</dd>
          </div>
        </dl>
        <DialogDescription>{t("studio.changed.description")}</DialogDescription>
        {(error || opened.error) && (
          <p role="alert" className="text-sm text-destructive">
            {opened.error ?? t("studio.actionFailed")}
          </p>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t("studio.changed.close")}
          </Button>
          <Button
            disabled={!preview || opened.opening}
            onClick={() => {
              if (!preview) return;
              void opened.open(preview.sandbox.id).then((openedOk) => {
                if (openedOk) onClose();
              });
            }}
          >
            {t("studio.card.preview")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
