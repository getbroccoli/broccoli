import { postJson } from "@/lib/postJson";

/** A public screen run's open visit and the page it shows, as the public routes answer it. */
export interface PublicScreenRun {
  id: string;
  page: { visit: number; stepKey: string; title: string; spec: unknown; state: unknown };
}

/** What a public request came to: the run, its end, or the HTTP status that refused it. */
export type PublicMove =
  | { outcome: "opened"; visitorToken: string; screenRun: PublicScreenRun }
  | { outcome: "moved"; screenRun: PublicScreenRun }
  | { outcome: "ended" }
  | { outcome: "refused"; status: number };

/** Opens a screen run of a public process; its answer holds the visitor's secret token. */
export async function startPublicScreenRun(
  moduleId: string,
  processKey: string,
): Promise<PublicMove> {
  const response = await postJson(`${pathOf(moduleId, processKey)}/screen-runs`, {});
  if (!response.ok) return { outcome: "refused", status: response.status };
  const opened = (await response.json()) as { visitorToken: string; screenRun: PublicScreenRun };
  return { outcome: "opened", ...opened };
}

/**
 * Gives the open visit a result with the page's state and the honeypot's value, which people leave
 * empty; the visitor's token proves the run is theirs.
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
  );
  if (!response.ok) return { outcome: "refused", status: response.status };
  const moved = (await response.json()) as { screenRun: PublicScreenRun | null };
  return moved.screenRun ? { outcome: "moved", screenRun: moved.screenRun } : { outcome: "ended" };
}

function pathOf(moduleId: string, processKey: string): string {
  return `/api/public-processes/${encodeURIComponent(moduleId)}/${encodeURIComponent(processKey)}`;
}
