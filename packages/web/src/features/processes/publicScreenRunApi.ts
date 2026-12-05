import { postJson } from "@/lib/postJson";

/** A public screen run's open visit and the page it shows, as the public routes answer it. */
export interface PublicScreenRun {
  id: string;
  page: { visit: number; stepKey: string; title: string; spec: unknown; state: unknown };
}

/** The company a public page belongs to, which frames it. */
export interface PublicCompany {
  name: string | null;
  logoUrl: string | null;
}

/** What opening a public process came to: its run with the visitor's token, or the HTTP status that refused it. */
export type PublicStart =
  | { outcome: "opened"; visitorToken: string; screenRun: PublicScreenRun; company: PublicCompany }
  | Refused;

/** What a result came to: the next page, the run's end, or the HTTP status that refused it. */
export type PublicMove =
  { outcome: "moved"; screenRun: PublicScreenRun } | { outcome: "ended" } | Refused;

/** Status 0 when the request did not reach Broccoli. */
type Refused = { outcome: "refused"; status: number };

/** Opens a screen run of a public process; its answer holds the visitor's secret token. */
export async function startPublicScreenRun(
  moduleId: string,
  processKey: string,
): Promise<PublicStart> {
  const response = await postJson(`${pathOf(moduleId, processKey)}/screen-runs`, {});
  if (!response.ok) return { outcome: "refused", status: response.status };
  const opened = (await response.json()) as Omit<
    Extract<PublicStart, { outcome: "opened" }>,
    "outcome"
  >;
  return { outcome: "opened", ...opened };
}

/**
 * Gives the open visit a result with what the page's inputs wrote and the honeypot's value, which
 * people leave empty; the visitor's token proves the run is theirs.
 */
export async function givePublicResult(
  { moduleId, processKey }: { moduleId: string; processKey: string },
  given: { visitorToken: string; screenRunId: string; visit: number; result: string },
  state: unknown,
  website: string,
): Promise<PublicMove> {
  const { visitorToken, screenRunId, visit, result } = given;
  const response = await postJson(
    `${pathOf(moduleId, processKey)}/screen-runs/${encodeURIComponent(screenRunId)}/results`,
    { visitorToken, visit, result, state, website },
    // A stalled send ends as unconfirmed, keeping the entries, rather than holding the form.
    AbortSignal.timeout(SEND_DEADLINE_MS),
  );
  if (!response.ok) return { outcome: "refused", status: response.status };
  const moved = (await response.json()) as { screenRun: PublicScreenRun | null };
  return moved.screenRun ? { outcome: "moved", screenRun: moved.screenRun } : { outcome: "ended" };
}

/** How long a send may take, its answer read included, before the page stops waiting. */
const SEND_DEADLINE_MS = 30_000;

function pathOf(moduleId: string, processKey: string): string {
  return `/api/public-processes/${encodeURIComponent(moduleId)}/${encodeURIComponent(processKey)}`;
}
