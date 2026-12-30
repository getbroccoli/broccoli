import { createContext, type ReactNode, use } from "react";

import type { FieldTexts } from "./autosave";

/** What is wrong with each field of the form around it; nothing in a form with its own Save. */
export const FieldProblems = createContext<FieldTexts>({});

type FieldProblem = {
  /** Marks the field's input as wrong and names the text that says why. */
  input: { "aria-invalid"?: true; "aria-describedby"?: string };
  /** The text for under the field. */
  note: ReactNode;
};

/** Reads one field's problem by its name in `FieldProblems`. */
export function useFieldProblem(): (field: string) => FieldProblem {
  const problems = use(FieldProblems);
  return (field) => {
    const text = problems[field];
    if (text === undefined) return { input: {}, note: null };
    const id = `problem-${field}`;
    return {
      input: { "aria-invalid": true, "aria-describedby": id },
      note: (
        <p id={id} className="text-xs text-destructive">
          {text}
        </p>
      ),
    };
  };
}
