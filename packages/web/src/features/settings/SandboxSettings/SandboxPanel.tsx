import { useQuery } from "@apollo/client/react";
import { useEffect, useRef } from "react";
import { Button, Sheet, SheetContent, SheetTitle, Skeleton } from "@getbroccoli/web-sdk/ui";

import { StoredSandboxDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { PanelCloseButton } from "./PanelCloseButton";
import { SandboxDetails } from "./SandboxDetails";

type Props = {
  sandboxId: string;
  onClose: () => void;
};

/** One sandbox over the list: its build, and Open and Stop while it runs. */
export function SandboxPanel({ sandboxId, onClose }: Props) {
  const { data, error, loading, refetch } = useQuery(StoredSandboxDocument, {
    variables: { id: sandboxId },
    fetchPolicy: "cache-and-network",
  });
  const sandbox = data?.storedSandbox;
  const imageBound = Boolean(sandbox?.releaseIdentity);
  const observedRun = useRef<{ id: string; state: string } | null>(null);
  const runId = sandbox?.run?.id;
  const runState = sandbox?.run?.state;
  const needsApproval = Boolean(
    imageBound &&
    (runState === "READY" || runState === "ENDED" || runState === "FAILED") &&
    sandbox?.buildApproval?.runId !== runId,
  );
  useEffect(() => {
    if (loading) return;
    const previous = observedRun.current;
    observedRun.current = runId && runState ? { id: runId, state: runState } : null;
    const changed = previous && (previous.id !== runId || previous.state !== runState);
    const reclaimed =
      previous?.id === runId && previous?.state === "RELEASING" && runState === "READY";
    if (imageBound && (reclaimed || (needsApproval && changed))) {
      void refetch().catch(() => {});
    }
  }, [imageBound, loading, needsApproval, refetch, runId, runState]);

  const refreshReview = async () => {
    const result = await refetch();
    if (result.error) throw new Error("Sandbox review request failed", { cause: result.error });
    return result.data?.storedSandbox;
  };

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      {/* Full screen on a phone, as the other settings panels. */}
      <SheetContent
        aria-describedby={undefined}
        className="max-md:inset-0 max-md:w-full max-md:rounded-none max-md:border-0"
      >
        {sandbox ? (
          <SandboxDetails
            sandbox={sandbox}
            onDeleted={onClose}
            reviewStatus={loading ? "loading" : error ? "failed" : null}
            onRefresh={refreshReview}
          />
        ) : (
          <div className="flex flex-col gap-4 p-6">
            <div className="flex items-center justify-between">
              <SheetTitle className="text-base">
                {loading ? <Skeleton className="h-6 w-48" /> : null}
                {!loading && t(error ? "sandboxes.loadFailed" : "sandboxes.notFound")}
              </SheetTitle>
              <PanelCloseButton />
            </div>
            {!loading && error && (
              <Button
                variant="outline"
                size="sm"
                className="self-start"
                onClick={() => void refetch()}
              >
                {t("sandboxes.retry")}
              </Button>
            )}
            {loading && <Skeleton className="h-40 w-full" />}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
