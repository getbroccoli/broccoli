/** How long a run's readiness probe may take before treating its origin as not serving yet. */
const READY_CHECK_TIMEOUT_MS = 2_000;

/**
 * Whether the run at `origin` answers its readiness check. A refused connection or timeout is an
 * expected state, so it answers false without logging.
 */
export async function originServing(origin: string): Promise<boolean> {
  try {
    const response = await fetch(`${origin}/readyz`, {
      signal: AbortSignal.timeout(READY_CHECK_TIMEOUT_MS),
    });
    return response.ok;
  } catch {
    return false;
  }
}
