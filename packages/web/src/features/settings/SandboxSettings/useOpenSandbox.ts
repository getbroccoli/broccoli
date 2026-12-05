import { PayloadFailure, usePayloadMutation } from "@broccoli/web-sdk/data";
import { useState } from "react";

import { OpenSandboxDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

/**
 * Opens a running sandbox in a new tab with a one-time sign-in link. The tab opens first, from the
 * click, so a blocked pop-up mints no link; the sandbox gets no opener and no referrer, and the link
 * never enters this page's history.
 */
export function useOpenSandbox() {
  const [openSandbox, { loading }] = usePayloadMutation(OpenSandboxDocument);
  const [error, setError] = useState<string | null>(null);

  const open = async (id: string) => {
    setError(null);
    const tab = window.open("", "_blank");
    if (!tab) {
      setError(t("sandboxes.openBlocked"));
      return;
    }
    tab.opener = null;
    try {
      const { url } = await openSandbox({ variables: { id } });
      if (url) goWithoutReferrer(tab, url);
    } catch (failure) {
      tab.close();
      setError(
        failure instanceof PayloadFailure
          ? (failure.payloadError as { message: string }).message
          : t("sandboxes.actionFailed"),
      );
    }
  };

  return { open, opening: loading, error };
}

/** Navigates from inside the tab's own blank page, so the tab's policy, not this page's, sends no referrer. */
function goWithoutReferrer(tab: Window, url: string): void {
  const link = tab.document.createElement("a");
  link.href = url;
  link.rel = "noreferrer";
  tab.document.body.append(link);
  link.click();
}
