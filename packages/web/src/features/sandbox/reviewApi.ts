export interface ReviewPerson {
  id: string;
  name: string;
  label: string;
  jobTitle?: string;
  managerId?: string;
  sample: boolean;
}

export const SANDBOX_SESSION_CHANNEL = "broccoli-sandbox-session";

export interface SandboxPeoplePage {
  people: ReviewPerson[];
  nextAfter: string | null;
  ownerId?: string;
  currentUserId?: string;
  revision?: string;
  display?: { name: string; release: string };
}

export type ReviewStatus =
  | { kind: "UNAVAILABLE" }
  | {
      kind: "CANDIDATE";
      runId: string;
      url: string;
      liveOrigin: string;
      person: ReviewPerson | null;
    }
  | {
      kind: "DEMO";
      runId: string;
      ownerId: string;
      userId: string;
      person: ReviewPerson | null;
      liveOrigin: string | null;
    };

export async function readReview<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    credentials: "same-origin",
    signal,
    cache: "no-store",
    headers: { "X-Sandbox-Review": "1" },
  });
  if (!response.ok) throw new ReviewRequestError(response.status);
  return response.json() as Promise<T>;
}

export interface ReviewSwitchRequest {
  targetUserId: string;
  revision?: string;
  /** The preview path to open after the switch, when the owner came from a page. */
  returnPath?: string;
}

export async function chooseReviewPerson(path: string, choice: ReviewSwitchRequest) {
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    referrerPolicy: "same-origin",
    referrer: "",
    cache: "no-store",
    headers: { "Content-Type": "application/json", "X-Sandbox-Review": "1" },
    body: JSON.stringify(choice),
    signal: AbortSignal.timeout(22_000),
  });
  if (!response.ok) throw new ReviewRequestError(response.status);
  return response;
}

export class ReviewRequestError extends Error {
  constructor(readonly status: number) {
    super();
  }
}

export function requiresReviewReopen(error: unknown): boolean {
  return error instanceof ReviewRequestError && [401, 403, 404, 409].includes(error.status);
}
