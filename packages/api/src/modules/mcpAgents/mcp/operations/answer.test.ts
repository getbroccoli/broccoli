import { describe, expect, it } from "vitest";

import { library } from "#test/support";
import { answered, outcomeOf } from "./answer";

const lend = library.operation("books.lend");

describe("what GraphQL answered", () => {
  it("is the operation's own result, without its namespace", () => {
    const payload = { book: { id: "b1" }, error: null };

    expect(outcomeOf(lend, { data: { books: { lend: payload } } })).toEqual({
      outcome: "answered_by_broccoli",
      content: { result: payload },
    });
  });

  it("names the field it could not answer beside the rest", () => {
    const answer = outcomeOf(library.operation("book"), {
      data: { book: { id: "b1", title: null } },
      errors: [{ message: "Hidden.", path: ["book", "title"] }],
    });

    expect(answer).toEqual({
      outcome: "answered_by_broccoli",
      content: {
        result: { id: "b1", title: null },
        errors: [{ message: "Hidden.", field: "title" }],
      },
    });
  });

  it("is a refusal when only the reason came back", () => {
    const answer = outcomeOf(lend, {
      data: null,
      errors: [{ message: "Not your book.", extensions: { code: "FORBIDDEN" } }],
    });

    expect(answer).toEqual({
      outcome: "refused_by_broccoli",
      message: "Not your book. Read the record before trying again.",
    });
  });

  it("gives each field's own sentence, or its code without one", () => {
    const fieldErrors = [
      { field: "price", code: "custom", message: "Enter a price in a known currency." },
      { field: "title", code: "required" },
    ];
    const answer = outcomeOf(library.operation("book"), {
      errors: [
        { message: "The input is invalid.", extensions: { code: "INVALID_INPUT", fieldErrors } },
      ],
    });

    expect(answer).toEqual({
      outcome: "mistake_in_agent_call",
      message: "The input is invalid. price: Enter a price in a known currency.; title: required",
    });
  });

  it("says a write that broke may have been saved", () => {
    const answer = outcomeOf(lend, {
      errors: [{ message: "Broken", extensions: { code: "INTERNAL_SERVER_ERROR" } }],
    });

    expect(answer).toEqual({
      outcome: "failed_in_broccoli",
      message:
        "Broccoli could not finish this, and may have saved it. Read the record before trying again.",
    });
  });
});

describe("a write's payload", () => {
  it("is a refusal when it has an error and saved nothing", () => {
    const result = { saved: [], refusedIds: ["b1"], error: { message: "Lent." } };

    expect(answered("books.lendMany", "write", { result })).toEqual({
      outcome: "refused_by_broccoli",
      content: { result, note: "Read the record before trying again." },
    });
  });

  it.each(["InvalidInputError", "NotFoundError"])(
    "is a mistake in the call when its error is %s",
    (__typename) => {
      const result = { saved: [], error: { __typename, message: "No such book." } };

      expect(answered("books.lendMany", "write", { result }).outcome).toBe("mistake_in_agent_call");
    },
  );

  it("is a refusal when its invalid input is a field the person may not change", () => {
    const fields = [{ field: "price", code: "not_editable" }];
    const error = { __typename: "InvalidInputError", message: "You can't change this.", fields };

    const { outcome } = answered("books.lendMany", "write", { result: { saved: [], error } });

    expect(outcome).toBe("refused_by_broccoli");
  });

  it("is a refusal when it left every row alone", () => {
    const result = { saved: [], refusedIds: ["b1"], error: null };

    expect(answered("books.lendMany", "write", { result }).outcome).toBe("refused_by_broccoli");
  });

  it("is an answer when there was nothing to change", () => {
    const result = { saved: [], refusedIds: [], error: null };

    expect(answered("books.lendMany", "write", { result }).outcome).toBe("answered_by_broccoli");
  });

  it("is an answer that names the refused rows when some were saved", () => {
    const result = { saved: [{ id: "b1" }], refusedIds: ["b2"], error: { message: "Lent." } };

    expect(answered("books.lendMany", "write", { result })).toEqual({
      outcome: "answered_by_broccoli",
      content: { result },
    });
  });

  it("keeps its error and ids when it is too large", () => {
    const saved = Array.from({ length: 600 }, (_, row) => ({
      id: `b${row}`,
      title: "x".repeat(200),
    }));
    const error = { message: "Lent." };

    const skipped = [{ book: { id: "b602", authorId: "a1" }, reason: "Reserved." }];
    const errors = Array.from({ length: 60 }, (_, row) => ({
      message: "Hidden.",
      field: `saved.${row}.author`,
    }));

    const { outcome, content } = answered("books.lendMany", "write", {
      result: { saved, refusedIds: ["b601"], skipped, error },
      errors,
    });

    expect(outcome).toBe("answered_by_broccoli");
    expect(content).toMatchObject({ resultOmitted: true, errors: errors.slice(0, 50) });
    expect(content!.result).toEqual({
      saved: saved.slice(0, 500).map(({ id }) => ({ id })),
      refusedIds: ["b601"],
      skipped: [{ book: { id: "b602" } }],
      error,
    });
  });
});

it("refuses a read whose answer is too large", () => {
  expect(() => answered("books", "read", { result: "x".repeat(103_000) })).toThrow(
    "The answer of books is too large. Ask for fewer fields or a smaller page.",
  );
});
