import { skipToken, useQuery } from "@apollo/client/react";
import { Skeleton } from "@getbroccoli/web-sdk/ui";

import { StudioRevertPreviewDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { ConfirmDialog } from "./ConfirmDialog";
import { TIME } from "./moment";
import type { UndoValues } from "./useStudioUndo";

type LiveRelease = {
  id: string;
  module: string;
  moduleName: string;
  version: string;
  requestedAt: string;
  releasedAt: string | null;
};

type Props = {
  open: boolean;
  /** The live release Undo puts back. */
  release: LiveRelease | null;
  pending: boolean;
  error?: string;
  onOpenChange: (open: boolean) => void;
  onConfirm: (values: UndoValues) => Promise<boolean>;
};

/** Asks the owner to put back the version before the live one, and what that loses. */
export function UndoDialog({ open, release, pending, error, onOpenChange, onConfirm }: Props) {
  const { data, error: readError } = useQuery(
    StudioRevertPreviewDocument,
    // A preview the server computes for this moment, never kept.
    open && release ? { variables: { releaseId: release.id }, fetchPolicy: "no-cache" } : skipToken,
  );
  const served = data?.sandboxes.revertPreview;
  const previous =
    served && release ? previousVersionOf(served.previousBuild.packages, release.module) : null;
  const lost = served && release ? lostChangesLine(served.changes, release) : null;
  const removesModule = served !== undefined && previous === null;
  const refusal = served?.refusal ?? null;

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!pending) onOpenChange(nextOpen);
      }}
      title={
        refusal
          ? t("studio.undo.refused", { version: release?.version ?? "" })
          : previous
            ? t("studio.undo.title", { module: release?.moduleName ?? "", previous })
            : removesModule
              ? t("studio.undo.remove.title", { module: release?.moduleName ?? "" })
              : t("studio.undo.heading", { version: release?.version ?? "" })
      }
      description={
        refusal ?? t(removesModule ? "studio.undo.remove.description" : "studio.undo.description")
      }
      confirmLabel={t(removesModule ? "studio.undo.remove.confirm" : "studio.undo.confirm")}
      destructive
      refused={refusal !== null}
      confirmDisabled={!served}
      pending={pending}
      error={error}
      onConfirm={async () => {
        if (!served || served.refusal !== null) return false;
        return onConfirm({
          releaseId: served.release.id,
          evidence: served.evidence,
          previous,
        });
      }}
    >
      {readError ? (
        <p role="alert" className="text-sm text-destructive">
          {t("studio.actionFailed")}
        </p>
      ) : served ? (
        lost && !refusal && <p className="text-sm text-red-800 wrap-anywhere">{lost}</p>
      ) : (
        <Skeleton className="h-4 w-48" />
      )}
    </ConfirmDialog>
  );
}

/** The version the live module had in the build before, which is what Undo would put back. */
function previousVersionOf(
  packages: readonly { module: string; version: string }[],
  module: string,
): string | null {
  return packages.find((one) => one.module === module)?.version ?? null;
}

function lostChangesLine(
  changes:
    | readonly {
        created: number;
        updated: number;
        deleted: number;
        createdThenDeleted: number;
      }[]
    | null,
  release: LiveRelease,
): string | null {
  const time = TIME.format(new Date(release.releasedAt ?? release.requestedAt));
  if (!changes) return t("studio.undo.lostUnknown", { time });
  const count = changes.reduce(
    (total, one) => total + one.created + one.updated + one.deleted + one.createdThenDeleted,
    0,
  );
  if (count === 0) return null;
  return count === 1
    ? t("studio.undo.lostOne", { time })
    : t("studio.undo.lost", { count: String(count), time });
}
