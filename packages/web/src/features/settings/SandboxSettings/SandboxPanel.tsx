import { useQuery } from "@apollo/client/react";
import { useEffect } from "react";
import { Button, Sheet, SheetContent, SheetTitle, Skeleton } from "@broccoli/web-sdk/ui";

import { StoredSandboxDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { PanelCloseButton } from "./PanelCloseButton";
import { SandboxDetails } from "./SandboxDetails";
import { sandboxState } from "./sandboxText";

/** How often the panel reloads while its sandbox starts. */
const POLL_MS = 2_000;

type Props = {
  sandboxId: string;
  onClose: () => void;
};

/** One sandbox over the list: its build, and Open and Stop while it runs. */
export function SandboxPanel({ sandboxId, onClose }: Props) {
  const { data, error, loading, refetch, startPolling, stopPolling } = useQuery(
    StoredSandboxDocument,
    { variables: { id: sandboxId }, fetchPolicy: "cache-and-network" },
  );
  const sandbox = data?.storedSandbox;
  const starting = sandbox ? sandboxState(sandbox.run) === "starting" : false;
  useEffect(() => {
    if (!starting) return;
    startPolling(POLL_MS);
    return stopPolling;
  }, [starting, startPolling, stopPolling]);

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      {/* Full screen on a phone, as the other settings panels. */}
      <SheetContent
        aria-describedby={undefined}
        className="max-md:inset-0 max-md:w-full max-md:rounded-none max-md:border-0"
      >
        {sandbox ? (
          <SandboxDetails sandbox={sandbox} onDeleted={onClose} />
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
