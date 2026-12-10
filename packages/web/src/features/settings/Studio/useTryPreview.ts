import { usePayloadMutation } from "@getbroccoli/web-sdk/data";

import {
  type StudioQuery,
  StudioDocument,
  StudioRestartPreviewDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { useOpenPreview } from "./useOpenPreview";

type Preview = NonNullable<NonNullable<StudioQuery["sandboxes"]>["preview"]>;

/** A restart changes the run and the card's state, which only the page's own read shows. */
const RELOAD_STUDIO = { refetch: [StudioDocument] };

/**
 * Try it: a running preview opens in a new tab; a stopped one starts again with the same packages,
 * and the owner selects Try it once more when it is ready, as the tab must come from their click.
 */
export function useTryPreview() {
  const opened = useOpenPreview();
  const [restart, restarting] = usePayloadMutation(StudioRestartPreviewDocument, RELOAD_STUDIO);

  const tryIt = async (preview: Preview) => {
    if (preview.state !== "PREVIEW_STOPPED") {
      await opened.open(preview.sandbox.id);
      return;
    }
    await restart({ variables: { input: { id: preview.sandbox.id } } }).catch(() => undefined);
  };

  return {
    tryIt,
    opening: opened.opening || restarting.loading,
    error: opened.error ?? failureText(restarting),
  };
}

function failureText(state: {
  payloadError: { message: string } | null;
  error: Error | undefined;
}): string | null {
  if (state.payloadError) return state.payloadError.message;
  return state.error ? t("studio.actionFailed") : null;
}
