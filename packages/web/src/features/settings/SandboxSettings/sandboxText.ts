import type { SandboxRunState } from "@/__generated__/graphql";
import { t } from "@/i18n";

/** What a sandbox is doing, from its latest run; no run, or an ended one, is stopped. */
export type SandboxState = "running" | "starting" | "stopped" | "failed";

export function sandboxState(run: { state: SandboxRunState } | null): SandboxState {
  switch (run?.state) {
    case "READY":
      return "running";
    case "PREPARING":
    case "RELEASING":
      return "starting";
    case "FAILED":
      return "failed";
    default:
      return "stopped";
  }
}

/** "Now" while it runs, else "Today 08:15", "Yesterday" or "1 Dec", in the browser's time zone. */
export function lastUsedText(lastUsedAt: string, now: Date, running: boolean): string {
  if (running) return t("sandboxes.lastUsed.now");
  const used = new Date(lastUsedAt);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(used, now)) return t("sandboxes.lastUsed.today", { time: TIME.format(used) });
  if (sameDay(used, yesterday)) return t("sandboxes.lastUsed.yesterday");
  return DAY.format(used);
}

/** The build under a sandbox's name: "0.9.2, current release" while live runs the same. */
export function buildText(release: string, liveRelease: string): string {
  return release === liveRelease ? t("sandboxes.build.current", { release }) : release;
}

/** The slot's address as people type it: host and port, no scheme. */
export function slotHost(url: string): string {
  return new URL(url).host;
}

const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

function sameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}
