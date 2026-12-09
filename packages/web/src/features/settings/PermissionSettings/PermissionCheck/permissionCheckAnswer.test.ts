import { expect, it } from "vitest";

import { checkAnswerText } from "./permissionCheckAnswer";

/** A refusal with nothing to name; each test changes the reason and what it names. */
const CHECK = {
  allowed: false,
  reason: "REFUSED_NO_GRANT" as const,
  profile: null,
  scopes: [] as string[],
  removedGrant: null,
};

/** Ana asking about Carl, who reports to Ben. */
const WORDS = {
  person: "Ana",
  profile: "Employee",
  scopes: [],
  action: "edit",
  object: "Profiles",
  field: "the job title",
  subject: "Carl",
  manager: "Ben",
  grant: null,
  self: false,
};

it("answers Ana editing Carl's job title with the profile and scope that allow it", () => {
  const check = {
    ...CHECK,
    allowed: true,
    reason: "ALLOWED_BY_GRANT" as const,
    profile: "EMPLOYEE",
  };

  const text = checkAnswerText(check, { ...WORDS, scopes: ["All reports"] });

  expect(text).toBe("Yes, via Employee · All reports.");
});

it("answers Ana cancelling her own time off with Employee's switched-off built-in grant", () => {
  const check = {
    ...CHECK,
    reason: "REFUSED_BUILT_IN_GRANT_REMOVED" as const,
    profile: "EMPLOYEE",
    removedGrant: "time_off.delete.self",
  };

  const text = checkAnswerText(check, {
    ...WORDS,
    action: "delete",
    object: "Time off",
    field: null,
    subject: "Ana",
    manager: "Mia",
    grant: "Cancel their own time off",
    self: true,
  });

  expect(text).toBe(
    'No. Employee\'s built-in grant "Cancel their own time off" is switched off in this workspace.',
  );
});

it("answers Ana viewing Oliver's NI number with the scopes her grants reach and nobody above him", () => {
  const check = { ...CHECK, reason: "REFUSED_OUT_OF_REACH" as const, scopes: ["direct_reports"] };

  const text = checkAnswerText(check, {
    ...WORDS,
    scopes: ["Direct reports"],
    action: "view",
    field: "the National Insurance number",
    subject: "Oliver",
    manager: null,
  });

  expect(text).toBe(
    "No. Their grants to view the National Insurance number reach direct reports; Oliver reports to nobody.",
  );
});

it("answers Oliver deleting himself with the owner never being deleted", () => {
  const check = { ...CHECK, reason: "REFUSED_OWNER_NEVER_DELETED" as const };

  const text = checkAnswerText(check, {
    ...WORDS,
    person: "Oliver",
    action: "delete",
    field: null,
    subject: "Oliver",
    manager: null,
    self: true,
  });

  expect(text).toBe("No. Nobody can delete the owner.");
});

it("names the subject's manager when grants miss a subject who has one", () => {
  const check = { ...CHECK, reason: "REFUSED_OUT_OF_REACH" as const, scopes: ["direct_reports"] };

  const text = checkAnswerText(check, { ...WORDS, scopes: ["Direct reports"] });

  expect(text).toBe(
    "No. Their grants to edit the job title reach direct reports; Carl reports to Ben.",
  );
});

it("says not themselves when grants miss the person asking about themselves", () => {
  const check = { ...CHECK, reason: "REFUSED_OUT_OF_REACH" as const, scopes: ["all_reports"] };

  const text = checkAnswerText(check, {
    ...WORDS,
    scopes: ["All reports"],
    subject: "Ana",
    manager: "Mia",
    self: true,
  });

  expect(text).toBe("No. Their grants to edit the job title reach all reports; not themselves.");
});

it("answers adding one's own record as a request that needs approval", () => {
  const check = { ...CHECK, allowed: true, reason: "ALLOWED_AS_REQUEST_NEEDING_APPROVAL" as const };

  const text = checkAnswerText(check, { ...WORDS, action: "add", object: "Time off", field: null });

  expect(text).toBe("Yes, as a request that needs approval.");
});

it("answers a sensitive field no grant names as opened only by naming it", () => {
  const check = { ...CHECK, reason: "REFUSED_SENSITIVE_FIELD_NOT_NAMED" as const };

  const text = checkAnswerText(check, { ...WORDS, field: "the National Insurance number" });

  expect(text).toBe("No: it's sensitive, so only a grant naming it opens it.");
});

it("answers no grant with the person, the action and the object", () => {
  const text = checkAnswerText(CHECK, { ...WORDS, action: "delete", field: null });

  expect(text).toBe("No. No profile Ana holds lets them delete Profiles.");
});

it("answers acting as oneself with the fixed rule", () => {
  const check = { ...CHECK, reason: "REFUSED_NEVER_ACTS_AS_THEMSELVES" as const };

  const text = checkAnswerText(check, { ...WORDS, action: "act as", field: null, self: true });

  expect(text).toBe("No. Nobody can act as themselves.");
});

it("answers acting as someone with more profiles by naming them", () => {
  const check = { ...CHECK, reason: "REFUSED_ACT_AS_NEEDS_THEIR_PROFILES" as const };

  const text = checkAnswerText(check, { ...WORDS, action: "act as", field: null });

  expect(text).toBe("No. Acting as Carl needs every profile they hold.");
});
