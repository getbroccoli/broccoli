import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useState } from "react";

import { StudioOpenPreviewDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

/**
 * Opens a running preview in a new tab with a one-time sign-in link. The tab opens first, from the
 * click, so a blocked pop-up mints no link; the preview gets no opener and no referrer, and the link
 * never enters this page's history.
 */
export function useOpenPreview() {
  const [openPreview, opening] = usePayloadMutation(StudioOpenPreviewDocument);
  const [blocked, setBlocked] = useState(false);

  const open = async (id: string) => {
    const tab = window.open("", "_blank");
    setBlocked(!tab);
    if (!tab) return;
    tab.opener = null;
    const opened = await openPreview({ variables: { id } }).catch(() => null);
    if (opened?.url) goWithoutReferrer(tab, opened.url);
    else tab.close();
  };

  const failed = opening.payloadError?.message ?? (opening.error && t("studio.actionFailed"));
  const error = blocked ? t("studio.openBlocked") : failed || null;
  return { open, opening: opening.loading, error };
}

/** Navigates from inside the tab's own blank page, so the tab's policy, not this page's, sends no referrer. */
function goWithoutReferrer(tab: Window, url: string): void {
  const link = tab.document.createElement("a");
  link.href = url;
  link.rel = "noreferrer";
  tab.document.body.append(link);
  link.click();
}
