/** By field: why its input can't be saved, in words for under the field, and that input. */
export type Problems = Readonly<Record<string, { text: string; input: string }>>;

/** By field: the words for under it. */
export type FieldTexts = Readonly<Record<string, string>>;

/** What a form that saves by itself needs to know about its values. */
export type AutosaveRules<V> = {
  /** What is wrong with the values, also with what was stored that way; empty when nothing is. */
  problems: (values: V) => Problems;
  /** Whether a change is a pick, which saves at once; typed input waits until its field is left. */
  isPick: (before: V, after: V) => boolean;
  /** The server's values with what `local` changed since `base` kept. */
  merge: (local: V, base: V, server: V) => V;
};

/** A form that saves by itself: one save of the whole form runs at a time, and the newest values win. */
export type Autosave<V> = {
  values: V;
  stored: V;
  /** The values on their way to the server. */
  sending: V | null;
  /** Whether finished input is still to be sent, after the running save or once it is right. */
  waiting: boolean;
  refused: { values: V; reason: string; fields: FieldTexts } | null;
  everSaved: boolean;
};

export type AutosaveEvent<V> =
  | { type: "changed"; values: V }
  /** A field was left, or Enter pressed in it. */
  | { type: "finished" }
  | { type: "retried" }
  | { type: "undone" }
  | { type: "saved"; stored: V }
  /** `fields` are the fields the server names. */
  | { type: "refused"; reason: string; fields: FieldTexts }
  /** The record was read again, such as after its receipt was read. */
  | { type: "refetched"; stored: V };

export type AutosaveStatus = "idle" | "unsaved" | "saving" | "saved" | "refused" | "incomplete";

export function autosaveOf<V>(stored: V): Autosave<V> {
  return {
    values: stored,
    stored,
    sending: null,
    waiting: false,
    refused: null,
    everSaved: false,
  };
}

/** The form after `event`. A new `sending` is a save to run. */
export function nextAutosave<V>(
  state: Autosave<V>,
  event: AutosaveEvent<V>,
  rules: AutosaveRules<V>,
): Autosave<V> {
  switch (event.type) {
    case "changed": {
      const changed = { ...state, values: event.values };
      return rules.isPick(state.values, event.values) ? sendOrWait(changed, rules) : changed;
    }
    case "finished":
      return sendOrWait(state, rules);
    case "retried":
      return sendOrWait({ ...state, refused: null }, rules);
    case "undone":
      return { ...state, values: state.stored, waiting: false, refused: null };
    case "saved": {
      const { stored } = event;
      const base = state.sending ?? state.stored;
      const values = rules.merge(state.values, base, stored);
      return sendWaiting({ ...state, values, stored, sending: null, everSaved: true }, rules);
    }
    case "refused": {
      const { reason, fields } = event;
      const refused = { values: state.sending ?? state.values, reason, fields };
      return sendWaiting({ ...state, sending: null, refused }, rules);
    }
    case "refetched": {
      const { stored } = event;
      const values = rules.merge(state.values, state.stored, stored);
      const next = { ...state, values, stored };
      return next.refused ? sendOrWait(next, rules) : sendWaiting(next, rules);
    }
  }
}

export function autosaveStatus<V>(state: Autosave<V>, rules: AutosaveRules<V>): AutosaveStatus {
  if (state.sending) return "saving";
  if (state.refused) return isExplained(state.refused, rules) ? "incomplete" : "refused";
  if (state.waiting && isHeldBack(state, rules)) return "incomplete";
  if (hasUnsaved(state)) return "unsaved";
  return state.everSaved ? "saved" : "idle";
}

/** What to say under each field: what holds a save back or, once one was refused, all that is wrong. */
export function shownProblems<V>(state: Autosave<V>, rules: AutosaveRules<V>): FieldTexts {
  if (state.refused) return { ...state.refused.fields, ...textsOf(rules.problems(state.values)) };
  return state.waiting ? textsOf(typedProblems(state, rules)) : {};
}

/** Whether anything typed or picked is not on the server yet. */
export function hasUnsaved<V>({ values, stored, sending }: Autosave<V>): boolean {
  return sending !== null || !same(values, stored);
}

/** Whether leaving now should lose nothing: what is unsaved has no fault the server could refuse. */
export function keepsOnLeaving<V>(state: Autosave<V>, rules: AutosaveRules<V>): boolean {
  if (!hasUnsaved(state)) return true;
  return (
    Object.keys(rules.problems(state.values)).length === 0 &&
    !same(state.values, state.refused?.values)
  );
}

/** The server's values, except each field that `local` changed since `base`. */
export function mergeFields<V extends object>(local: V, base: V, server: V): V {
  const changed = changedFields(local, base);
  return { ...server, ...Object.fromEntries(changed.map((field) => [field, local[field]])) };
}

/** The fields of `values` that differ from `base`. */
export function changedFields<V extends object>(values: V, base: V): (keyof V)[] {
  return (Object.keys(values) as (keyof V)[]).filter((field) => !same(values[field], base[field]));
}

function sendWaiting<V>(state: Autosave<V>, rules: AutosaveRules<V>): Autosave<V> {
  return state.waiting ? sendOrWait(state, rules) : state;
}

function sendOrWait<V>(state: Autosave<V>, rules: AutosaveRules<V>): Autosave<V> {
  const { values, stored, sending, refused } = state;
  if (sending) return { ...state, waiting: !same(values, sending) };
  if (same(values, stored)) return { ...state, waiting: false, refused: null };
  if (isHeldBack(state, rules)) return { ...state, waiting: true, refused: null };
  if (same(values, refused?.values)) return { ...state, waiting: false };
  return { ...state, sending: values, waiting: false, refused: null };
}

/** Only what was typed badly holds back a save; the server judges what was stored that way. */
function isHeldBack<V>(state: Autosave<V>, rules: AutosaveRules<V>): boolean {
  return Object.keys(typedProblems(state, rules)).length > 0;
}

function typedProblems<V>({ values, stored }: Autosave<V>, rules: AutosaveRules<V>): Problems {
  const before = rules.problems(stored);
  return Object.fromEntries(
    Object.entries(rules.problems(values)).filter(
      ([field, { input }]) => before[field]?.input !== input,
    ),
  );
}

/** Whether the form itself can say what is wrong with every field the server refused. */
function isExplained<V>(
  { values, fields }: NonNullable<Autosave<V>["refused"]>,
  rules: AutosaveRules<V>,
): boolean {
  const known = rules.problems(values);
  const named = Object.keys(fields);
  return named.length > 0 && named.every((field) => field in known);
}

function textsOf(problems: Problems): FieldTexts {
  return Object.fromEntries(Object.entries(problems).map(([field, { text }]) => [field, text]));
}

/** Form values hold plain JSON, in one key order. */
function same(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}
