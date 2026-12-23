/** A partial item decision kept until it is submitted, cancelled, closed or signed out. */
export interface TaskDecisionDraft {
  choices: Record<number, "approved" | "rejected">;
  reasons: Record<number, string>;
  comment: string;
}

/** Every draft's key starts with this, so signing out clears the older ones too. */
const ALL_DRAFTS_PREFIX = "broccoli:task-decision-draft:";
/** Version 2: older drafts hold approvals nobody chose, which must not come back. */
const DRAFT_PREFIX = `${ALL_DRAFTS_PREFIX}v2:`;

/** Reasons and comments stay in this page's memory only: a reload clears them, choices stay. */
const draftTexts = new Map<string, Pick<TaskDecisionDraft, "reasons" | "comment">>();

/** The local storage key for one person's draft of one task; the browser keeps it per origin. */
export function taskDecisionDraftKey({
  userId,
  taskId,
}: {
  userId: string;
  taskId: string;
}): string {
  return `${DRAFT_PREFIX}${userId}:${taskId}`;
}

/** Only an approve or reject per item position reaches storage, whatever the caller passed. */
function validChoicesOf(raw: Record<string, unknown>): TaskDecisionDraft["choices"] {
  const choices: TaskDecisionDraft["choices"] = {};
  for (const [position, choice] of Object.entries(raw)) {
    if (choice === "approved" || choice === "rejected") choices[Number(position)] = choice;
  }
  return choices;
}

/** Reads a draft: choices from local storage, reasons and comment from this page's memory. */
export function readTaskDecisionDraft(key: string | null | undefined): TaskDecisionDraft | null {
  if (!key || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TaskDecisionDraft> | null;
    if (!parsed || typeof parsed !== "object") return null;
    const choices = validChoicesOf(parsed.choices ?? {});
    return { choices, ...(draftTexts.get(key) ?? { reasons: {}, comment: "" }) };
  } catch {
    return null;
  }
}

export function saveTaskDecisionDraft(
  key: string | null | undefined,
  { choices, reasons, comment }: TaskDecisionDraft,
): void {
  if (!key || typeof window === "undefined") return;
  draftTexts.set(key, { reasons, comment });
  try {
    window.localStorage.setItem(key, JSON.stringify({ choices: validChoicesOf(choices) }));
  } catch {
    // Storage may be full or disabled; the decision still works.
  }
}

export function clearTaskDecisionDraft(key: string | null | undefined): void {
  if (!key || typeof window === "undefined") return;
  draftTexts.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}

/** Clears every task decision draft in this browser, as signing out or switching user does. */
export function clearTaskDecisionDrafts(): void {
  if (typeof window === "undefined") return;
  draftTexts.clear();
  try {
    const storage = window.localStorage;
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (key?.startsWith(ALL_DRAFTS_PREFIX)) keys.push(key);
    }
    for (const key of keys) storage.removeItem(key);
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}
