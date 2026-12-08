import { z } from "zod";

import { MAX_SANDBOX_TICKET_LENGTH } from "./sandboxTicket";

export const REVIEW_BOOTSTRAP_PATH = "/sign-in?review=1";
export const REVIEW_PEOPLE_PATH = "/sandbox-readout/v1/review-people";
export const REVIEW_SIGN_IN_PATH = "/sandbox-readout/v1/review-sign-in";
export const REVIEW_DEADLINE_MS = 20_000;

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
        name: z.string().min(1).max(160),
        label: z.string().min(1).max(100),
        sample: z.boolean(),
      }),
    )
    .max(REVIEW_PEOPLE_LIMIT),
  nextAfter: reviewTarget.nullable(),
});
export type ReviewPeoplePage = z.infer<typeof reviewPeoplePage>;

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
