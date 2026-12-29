import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useState } from "react";

import { StudioOpenPreviewDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { mutationFailureText } from "./mutationFailureText";

/** How often to ask again while a ready preview's origin is still starting. */
const PREVIEW_POLL_INTERVAL_MS = 2_000;

/** How long the owner waits for a starting preview before closing its tab. */
const PREVIEW_WAIT_LIMIT_MS = 90_000;

type OpenPreview = (options: { variables: { id: string } }) => Promise<{
  url?: string | null;
  preparing: boolean;
}>;

/**
 * Opens a running preview in a new tab from the click, so a blocked pop-up mints no link, and keeps
 * polling while the preview is still starting.
 */
export function useOpenPreview() {
  const [openPreview, opening] = usePayloadMutation(StudioOpenPreviewDocument);
  const [blocked, setBlocked] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [timedOut, setTimedOut] = useState(false);

  const open = async (id: string): Promise<boolean> => {
    setTimedOut(false);
    const tab = window.open("", "_blank");
    setBlocked(!tab);
    if (!tab) return false;
    tab.opener = null;
    showPreparing(tab);
    setWaiting(true);
    try {
      const opened = await linkWhenServing(openPreview, id, tab);
      if (tab.closed) return false;
      if (opened?.url) {
        goWithoutReferrer(tab, opened.url);
        return true;
      }
      tab.close();
      if (!opened) setTimedOut(true);
      return false;
    } catch {
      tab.close();
      return false;
    } finally {
      setWaiting(false);
    }
  };

  const error = blocked
    ? t("studio.openBlocked")
    : timedOut
      ? t("studio.preview.timeout")
      : mutationFailureText(opening);
  return { open, opening: opening.loading || waiting, error };
}

/** Polls until the preview serves, the tab closes, or the wait runs out and the answer is null. */
async function linkWhenServing(openPreview: OpenPreview, id: string, tab: Window) {
  const deadline = Date.now() + PREVIEW_WAIT_LIMIT_MS;
  while (!tab.closed) {
    const opened = await openPreview({ variables: { id } });
    if (!opened.preparing) return opened;
    if (Date.now() >= deadline) return null;
    await wait(PREVIEW_POLL_INTERVAL_MS);
  }
  return null;
}

/** Writes the waiting page into the blank tab, from this page's own copy. */
function showPreparing(tab: Window): void {
  const text = t("studio.preview.preparing");
  tab.document.title = text;
  const message = tab.document.createElement("p");
  message.textContent = text;
  tab.document.body.replaceChildren(message);
}

/** Waits between readiness polls. */
function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** Navigates from inside the tab's own blank page, so the tab's policy, not this page's, sends no referrer. */
function goWithoutReferrer(tab: Window, url: string): void {
  const link = tab.document.createElement("a");
  link.href = url;
  link.rel = "noreferrer";
  tab.document.body.append(link);
  link.click();
}
