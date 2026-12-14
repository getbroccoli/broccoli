/** How often the tab asks whether Broccoli is back. */
const POLL_INTERVAL_MS = 2_000;

/** How long a switch's restart may take before this tab stops waiting. */
const RESTART_TIMEOUT_MS = 3 * 60_000;

/**
 * Waits for Broccoli to stop answering `/healthz` and answer again, then reloads the tab so its
 * menus and routes match the modules that run now. Resolves false when stopped or after timeout.
 */
export async function reloadAfterRestart(signal: AbortSignal): Promise<boolean> {
  const deadline = Date.now() + RESTART_TIMEOUT_MS;
  let stopped = false;
  while (!signal.aborted && Date.now() < deadline) {
    await pause(POLL_INTERVAL_MS, signal);
    if (signal.aborted) break;
    const answers = await healthResponds(signal);
    if (!answers) stopped = true;
    else if (stopped) {
      window.location.reload();
      return true;
    }
  }
  return false;
}

async function healthResponds(signal: AbortSignal): Promise<boolean> {
  try {
    const response = await fetch("/healthz", { cache: "no-store", signal });
    return response.ok;
  } catch {
    return false;
  }
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(finish, ms);
    function finish() {
      signal.removeEventListener("abort", finish);
      clearTimeout(timer);
      resolve();
    }
    signal.addEventListener("abort", finish, { once: true });
    if (signal.aborted) finish();
  });
}
