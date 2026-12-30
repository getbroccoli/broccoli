import { describe, expect, it } from "vitest";

import {
  type Autosave,
  type AutosaveEvent,
  autosaveOf,
  type AutosaveRules,
  autosaveStatus,
  changedFields,
  keepsOnLeaving,
  mergeFields,
  nextAutosave,
  type Problems,
  shownProblems,
} from "./autosave";

type Trip = { place: string; colour: string; note: string };

const rules: AutosaveRules<Trip> = {
  problems: ({ place }): Problems =>
    /^\s*[A-Z]/.test(place) ? {} : { place: { text: "Name the place.", input: place } },
  isPick: (before, after) => before.colour !== after.colour,
  merge: mergeFields,
};

const STORED: Trip = { place: "Leeds", colour: "red", note: "" };
const UNFINISHED: Trip = { ...STORED, place: "" };

describe("nextAutosave", () => {
  it("saves a pick at once", () => {
    const state = after({ type: "changed", values: { ...STORED, colour: "blue" } });

    expect(state.sending).toEqual({ ...STORED, colour: "blue" });
  });

  it("saves typed text once its field is left", () => {
    const typed = after({ type: "changed", values: { ...STORED, place: "York" } });
    expect(typed.sending).toBeNull();

    expect(from(typed, { type: "finished" }).sending).toEqual({ ...STORED, place: "York" });
  });

  it("saves nothing when a field is left as it was", () => {
    expect(after({ type: "finished" }).sending).toBeNull();
  });

  it("sends what was changed while saving in the next save", () => {
    const saving = after({ type: "changed", values: { ...STORED, colour: "blue" } });
    const changed = from(
      saving,
      { type: "changed", values: { ...STORED, colour: "blue", place: "York" } },
      { type: "finished" },
      { type: "changed", values: { ...STORED, colour: "green", place: "York" } },
    );
    expect(changed.sending).toEqual({ ...STORED, colour: "blue" });

    const next = from(changed, { type: "saved", stored: { ...STORED, colour: "blue" } });
    expect(next.sending).toEqual({ ...STORED, colour: "green", place: "York" });
  });

  it("saves a value put back while its change was saving", () => {
    const state = after(
      { type: "changed", values: { ...STORED, colour: "blue" } },
      { type: "changed", values: STORED },
      { type: "saved", stored: { ...STORED, colour: "blue" } },
    );

    expect(state.sending).toEqual(STORED);
  });

  it("shows the saved text as the server stored it", () => {
    const state = after(
      { type: "changed", values: { ...STORED, place: " York " } },
      { type: "finished" },
      { type: "saved", stored: { ...STORED, place: "York" } },
    );

    expect(state.values.place).toBe("York");
    expect(autosaveStatus(state, rules)).toBe("saved");
  });

  it("keeps what is being typed when a save answers", () => {
    const state = after(
      { type: "changed", values: { ...STORED, colour: "blue" } },
      { type: "changed", values: { ...STORED, colour: "blue", place: "Yo" } },
      { type: "saved", stored: { ...STORED, colour: "blue", note: "Rewritten" } },
    );

    expect(state.values).toEqual({ place: "Yo", colour: "blue", note: "Rewritten" });
    expect(state.sending).toBeNull();
  });

  it("keeps incomplete input without saving it", () => {
    const state = after(
      { type: "changed", values: { ...STORED, place: "" } },
      { type: "changed", values: { ...STORED, place: "", colour: "blue" } },
    );

    expect(state.sending).toBeNull();
    expect(state.values).toEqual({ ...STORED, place: "", colour: "blue" });
    expect(autosaveStatus(state, rules)).toBe("incomplete");
  });

  it("does not send refused input again when a field is left", () => {
    expect(from(refused(), { type: "finished" }).sending).toBeNull();
  });

  it("sends refused input again on request", () => {
    expect(from(refused(), { type: "retried" }).sending).toEqual({ ...STORED, place: "York" });
  });

  it("sends refused input again once something else changes", () => {
    const state = from(refused(), {
      type: "changed",
      values: { ...STORED, place: "York", colour: "blue" },
    });

    expect(state.sending).toEqual({ ...STORED, place: "York", colour: "blue" });
  });

  it("goes back to the saved values on Undo", () => {
    const state = from(refused(), { type: "undone" });

    expect(state.values).toEqual(STORED);
    expect(autosaveStatus(state, rules)).toBe("idle");
  });

  it("keeps unsaved input when the record is read again", () => {
    const state = after(
      { type: "changed", values: { ...STORED, place: "Yo" } },
      { type: "refetched", stored: { ...STORED, note: "From a receipt" } },
    );

    expect(state.values).toEqual({ place: "Yo", colour: "red", note: "From a receipt" });
  });

  it("saves a change beside a field that was already empty, and leaves that field empty", () => {
    const state = from(autosaveOf(UNFINISHED), {
      type: "changed",
      values: { ...UNFINISHED, colour: "blue" },
    });

    expect(state.sending).toEqual({ ...UNFINISHED, colour: "blue" });
  });

  it("keeps bad input typed into a field that was already empty without saving it", () => {
    const state = from(
      autosaveOf(UNFINISHED),
      { type: "changed", values: { ...UNFINISHED, place: "?" } },
      { type: "finished" },
    );

    expect(state.sending).toBeNull();
    expect(shownProblems(state, rules)).toEqual({ place: "Name the place." });
  });

  it("keeps a change the server refuses for a field that was already empty, and marks that field", () => {
    const state = from(autosaveOf(UNFINISHED), ...refusedForPlace);

    expect(state.values).toEqual({ ...UNFINISHED, colour: "blue" });
    expect(shownProblems(state, rules)).toEqual({ place: "Name the place." });
    expect(autosaveStatus(state, rules)).toBe("incomplete");
  });

  it("saves refused input once a newer reading completes it", () => {
    const state = from(autosaveOf(UNFINISHED), ...refusedForPlace, {
      type: "refetched",
      stored: STORED,
    });

    expect(state.sending).toEqual({ ...STORED, place: "Leeds", colour: "blue" });
  });
});

describe("shownProblems", () => {
  it("has what the server says of a field the form finds fine", () => {
    expect(shownProblems(refused(), rules)).toEqual({ place: "York is closed." });
  });

  it("is empty before the form tries to save", () => {
    const state = after({ type: "changed", values: { ...STORED, place: "" } });

    expect(shownProblems(state, rules)).toEqual({});
  });
});

describe("autosaveStatus", () => {
  it("is saving until the server answers", () => {
    const state = after({ type: "changed", values: { ...STORED, colour: "blue" } });

    expect(autosaveStatus(state, rules)).toBe("saving");
  });

  it("is refused after the server refuses", () => {
    expect(autosaveStatus(refused(), rules)).toBe("refused");
  });

  it("is idle once a newer reading holds what was refused", () => {
    const state = from(refused(), { type: "refetched", stored: { ...STORED, place: "York" } });

    expect(autosaveStatus(state, rules)).toBe("idle");
  });

  it("is unsaved while text is being typed", () => {
    const state = after({ type: "changed", values: { ...STORED, place: "" } });

    expect(autosaveStatus(state, rules)).toBe("unsaved");
  });
});

describe("changedFields", () => {
  it("names only the fields that differ, lists compared by what they hold", () => {
    const stored = { place: "Leeds", note: "", people: ["Maya"] };

    expect(changedFields({ place: "York", note: "", people: ["Maya"] }, stored)).toEqual(["place"]);
  });
});

describe("keepsOnLeaving", () => {
  it("is true for typed input that can still be saved", () => {
    const state = after({ type: "changed", values: { ...STORED, place: "York" } });

    expect(keepsOnLeaving(state, rules)).toBe(true);
  });

  it("is false for incomplete input", () => {
    const state = after({ type: "changed", values: { ...STORED, place: "" } });

    expect(keepsOnLeaving(state, rules)).toBe(false);
  });

  it("is false while a save the server can refuse for an empty field is on its way", () => {
    const state = from(autosaveOf(UNFINISHED), {
      type: "changed",
      values: { ...UNFINISHED, colour: "blue" },
    });

    expect(keepsOnLeaving(state, rules)).toBe(false);
  });

  it("is false for input the server refused", () => {
    expect(keepsOnLeaving(refused(), rules)).toBe(false);
  });
});

function refused(): Autosave<Trip> {
  return after(
    { type: "changed", values: { ...STORED, place: "York" } },
    { type: "finished" },
    { type: "refused", reason: "York is closed.", fields: { place: "York is closed." } },
  );
}

const refusedForPlace: AutosaveEvent<Trip>[] = [
  { type: "changed", values: { ...UNFINISHED, colour: "blue" } },
  { type: "refused", reason: "Invalid input.", fields: { place: "Invalid." } },
];

function after(...events: AutosaveEvent<Trip>[]): Autosave<Trip> {
  return from(autosaveOf(STORED), ...events);
}

function from(state: Autosave<Trip>, ...events: AutosaveEvent<Trip>[]): Autosave<Trip> {
  return events.reduce((current, event) => nextAutosave(current, event, rules), state);
}
