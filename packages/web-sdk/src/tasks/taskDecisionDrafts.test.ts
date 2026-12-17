import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { TaskDecisionDraft } from "./taskDecisionDrafts";

const KEY = "broccoli:task-decision-draft:workspace:user:task";
const OTHER_KEY = "broccoli:task-decision-draft:workspace:user:other-task";

let stored: Map<string, string>;

beforeEach(() => {
  stored = new Map();
  vi.stubGlobal("window", { localStorage: localStorageOf(stored) });
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("keeps reasons and comment in the page without writing them to storage", async () => {
  const drafts = await import("./taskDecisionDrafts");

  drafts.saveTaskDecisionDraft(KEY, {
    choices: { 0: "rejected" },
    reasons: { 0: "Receipt is missing" },
    comment: "Please resubmit",
  });

  expect(drafts.readTaskDecisionDraft(KEY)).toEqual({
    choices: { 0: "rejected" },
    reasons: { 0: "Receipt is missing" },
    comment: "Please resubmit",
  });
  expect(JSON.parse(stored.get(KEY)!)).toEqual({ choices: { 0: "rejected" } });
});

it("keeps only choices after a reload", async () => {
  const page = await import("./taskDecisionDrafts");
  page.saveTaskDecisionDraft(KEY, {
    choices: { 0: "rejected", 1: "approved" },
    reasons: { 0: "Receipt is missing" },
    comment: "Please resubmit",
  });

  vi.resetModules();
  const reloaded = await import("./taskDecisionDrafts");

  expect(reloaded.readTaskDecisionDraft(KEY)).toEqual({
    choices: { 0: "rejected", 1: "approved" },
    reasons: {},
    comment: "",
  });
});

it("stores only approved or rejected choices", async () => {
  const drafts = await import("./taskDecisionDrafts");
  const choices = { 0: "approved", 1: "Amira Haddad", 2: "rejected" };

  drafts.saveTaskDecisionDraft(KEY, {
    choices: choices as TaskDecisionDraft["choices"],
    reasons: {},
    comment: "",
  });

  expect(JSON.parse(stored.get(KEY)!)).toEqual({ choices: { 0: "approved", 2: "rejected" } });
});

it("scrubs text from a draft saved by an older version", async () => {
  stored.set(
    KEY,
    JSON.stringify({
      choices: { 0: "rejected" },
      reasons: { 0: "Receipt is missing" },
      comment: "Please resubmit",
    }),
  );
  const drafts = await import("./taskDecisionDrafts");

  const draft = drafts.readTaskDecisionDraft(KEY);

  expect(draft).toEqual({ choices: { 0: "rejected" }, reasons: {}, comment: "" });
  expect(JSON.parse(stored.get(KEY)!)).toEqual({ choices: { 0: "rejected" } });
});

it("forgets text and choices when every draft is cleared", async () => {
  const drafts = await import("./taskDecisionDrafts");
  drafts.saveTaskDecisionDraft(KEY, {
    choices: { 0: "rejected" },
    reasons: { 0: "Receipt is missing" },
    comment: "Please resubmit",
  });
  drafts.saveTaskDecisionDraft(OTHER_KEY, {
    choices: { 0: "approved" },
    reasons: {},
    comment: "Fine by me",
  });

  drafts.clearTaskDecisionDrafts();

  expect(drafts.readTaskDecisionDraft(KEY)).toBeNull();
  expect(drafts.readTaskDecisionDraft(OTHER_KEY)).toBeNull();
  expect(stored.size).toBe(0);
});

function localStorageOf(items: Map<string, string>) {
  return {
    get length() {
      return items.size;
    },
    key: (index: number) => [...items.keys()][index] ?? null,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}
