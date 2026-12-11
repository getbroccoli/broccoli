import { z } from "zod";

import { MAX_SANDBOX_TICKET_LENGTH } from "./sandboxTicket";

export const REVIEW_BOOTSTRAP_PATH = "/sign-in?review=1";
export const REVIEW_PEOPLE_PATH = "/sandbox-readout/v1/review-people";
export const REVIEW_APP_MENU_PATH = "/sandbox-readout/v1/app-menu";
export const REVIEW_SIGN_IN_PATH = "/sandbox-readout/v1/review-sign-in";
export const REVIEW_DEADLINE_MS = 20_000;
/** The largest switch or confirm body: an id, a revision or a handoff, and a return path. */
export const MAX_REVIEW_BODY_BYTES = 4 * 1024;
/** Signing in to a review also carries a signed ticket, which needs more room. */
export const MAX_REVIEW_SIGN_IN_BODY_BYTES = MAX_REVIEW_BODY_BYTES + MAX_SANDBOX_TICKET_LENGTH;
/** How long one review call to live or the child may take before the review gives up. */
export const REVIEW_CALL_TIMEOUT_MS = 10_000;
/** At most one refusal line per stage per interval, so a caller cannot fill the log. */
export const REFUSAL_LOG_INTERVAL_MS = 5_000;
/** The most a review sends of a person's display name. */
export const REVIEW_PERSON_NAME_MAX_LENGTH = 160;
/** The most a review sends of a person's role label. */
export const REVIEW_PERSON_LABEL_MAX_LENGTH = 100;
/** The most a review sends of a person's job title. */
export const REVIEW_PERSON_JOB_TITLE_MAX_LENGTH = 100;
/** The longest return path a review carries; a longer value falls back to the preview's start. */
export const MAX_REVIEW_RETURN_PATH_LENGTH = 2048;
/** More pages than a build's menu adds: a longer reply is refused rather than diffed. */
export const MAX_REVIEW_MENU_PATHS = 200;
/** The most a review sends of one module's id or menu label. */
export const REVIEW_MENU_TEXT_MAX_LENGTH = 100;
/** Where a switch returns when the review carries no usable path. */
export const REVIEW_RETURN_PATH_DEFAULT = "/";

/** A stable sandbox-only account identifier, or the cursor emitted for that account. */
export const reviewTarget = z.string().min(1).max(128);
export const reviewHandle = z.base64url().length(43);
export const reviewOrigin = z.url({ protocol: /^https?$/ });

export const reviewChoiceSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("HANDOFF"),
    handoff: reviewHandle,
    boundReviewId: reviewHandle.optional(),
  }),
  z.strictObject({
    kind: z.literal("DEMO"),
    reviewId: reviewHandle,
    targetUserId: reviewTarget,
  }),
]);
export type ReviewChoice = z.infer<typeof reviewChoiceSchema>;

export const reviewExchangeSchema = z.strictObject({
  origin: reviewOrigin,
  deadlineAt: z.int().positive(),
  choice: reviewChoiceSchema,
});
export const reviewExchangeReply = z.strictObject({
  id: reviewHandle,
  reviewId: reviewHandle,
  ownerId: reviewTarget,
  targetUserId: reviewTarget,
  ticket: z.string().max(MAX_SANDBOX_TICKET_LENGTH),
  kind: z.enum(["OPEN", "SWITCH"]),
  expiresAt: z.iso.datetime(),
  liveOrigin: reviewOrigin.nullable(),
  returnPath: z.string().max(MAX_REVIEW_RETURN_PATH_LENGTH).optional(),
});
export type ReviewExchangeReply = z.infer<typeof reviewExchangeReply>;

export const reviewSignInBody = z.strictObject({
  ticket: z.string().max(MAX_SANDBOX_TICKET_LENGTH),
  kind: z.enum(["OPEN", "SWITCH"]),
});

export const reviewPeopleQuery = z.strictObject({
  search: z.string().trim().max(80),
  after: reviewTarget.nullable(),
  subject: reviewTarget.optional(),
});
export type ReviewPeopleQuery = z.infer<typeof reviewPeopleQuery>;

export const REVIEW_PEOPLE_LIMIT = 40;
export const reviewPeoplePage = z.strictObject({
  people: z
    .array(
      z.strictObject({
        id: reviewTarget,
        name: z.string().min(1).max(REVIEW_PERSON_NAME_MAX_LENGTH),
        label: z.string().min(1).max(REVIEW_PERSON_LABEL_MAX_LENGTH),
        jobTitle: z.string().min(1).max(REVIEW_PERSON_JOB_TITLE_MAX_LENGTH).optional(),
        managerId: reviewTarget.optional(),
        sample: z.boolean(),
      }),
    )
    .max(REVIEW_PEOPLE_LIMIT),
  nextAfter: reviewTarget.nullable(),
});
export type ReviewPeoplePage = z.infer<typeof reviewPeoplePage>;

/** One entry of the preview's app menu: the module whose page it opens, its label and its path. */
export const reviewMenuEntry = z.strictObject({
  moduleId: z.string().min(1).max(REVIEW_MENU_TEXT_MAX_LENGTH),
  label: z.string().min(1).max(REVIEW_MENU_TEXT_MAX_LENGTH),
  path: z.string().min(1).max(MAX_REVIEW_RETURN_PATH_LENGTH),
});
export type ReviewMenuEntry = z.infer<typeof reviewMenuEntry>;

/** The preview's app menu: its paths, which live diffs with its own, and the entries that name them. */
export const reviewAppMenuPage = z.strictObject({
  paths: z.array(z.string().min(1).max(MAX_REVIEW_RETURN_PATH_LENGTH)).max(MAX_REVIEW_MENU_PATHS),
  entries: z.array(reviewMenuEntry).max(MAX_REVIEW_MENU_PATHS).optional(),
});
export type ReviewAppMenuPage = z.infer<typeof reviewAppMenuPage>;

/**
 * The path a switch returns to, or `/` when a browser could read it as another host: one leading
 * slash, no control character, and an origin that stays the preview's.
 */
export function safeReviewReturnPath(value: string): string {
  const sameOriginPath =
    value.startsWith("/") &&
    !hasControlCharacter(value) &&
    value.length <= MAX_REVIEW_RETURN_PATH_LENGTH &&
    URL.canParse(value, "http://x") &&
    new URL(value, "http://x").origin === "http://x";
  return sameOriginPath ? value : REVIEW_RETURN_PATH_DEFAULT;
}

/**
 * Where a preview opens: the first page its menu adds to live's, else its start. A menu path that
 * could leave the preview's host is skipped.
 */
export function reviewLandingPath(
  livePaths: readonly string[],
  previewPaths: readonly string[],
): string {
  const live = new Set(livePaths);
  const added = previewPaths.find((path) => !live.has(path) && safeReviewReturnPath(path) === path);
  return added ?? REVIEW_RETURN_PATH_DEFAULT;
}

/** The module's menu label in the preview: the first entry it adds to live's, else its own. */
export function reviewMenuLabel(
  livePaths: readonly string[],
  entries: readonly ReviewMenuEntry[],
  moduleId: string | null,
): string | null {
  const live = new Set(livePaths);
  const added = entries.find((entry) => !live.has(entry.path));
  if (added) return added.label;
  return entries.find((entry) => entry.moduleId === moduleId)?.label ?? null;
}

/** A browser strips these before it parses a URL, so `/\t/elsewhere` would otherwise leave the host. */
function hasControlCharacter(value: string): boolean {
  return [...value].some((character) => {
    const code = character.charCodeAt(0);
    return code <= 0x20 || code === 0x7f;
  });
}

export function reviewPeopleParams(query: ReviewPeopleQuery): URLSearchParams {
  const params = new URLSearchParams({ search: query.search });
  if (query.after !== null) params.set("after", query.after);
  if (query.subject !== undefined) params.set("subject", query.subject);
  return params;
}

export function parseReviewPeopleParams(params: URLSearchParams, includeSubject = false) {
  return reviewPeopleQuery.safeParse({
    search: params.get("search") ?? "",
    after: params.get("after"),
    subject: includeSubject ? (params.get("subject") ?? undefined) : undefined,
  });
}
