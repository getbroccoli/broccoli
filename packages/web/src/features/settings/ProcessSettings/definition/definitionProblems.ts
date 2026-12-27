import { hasMessage, t } from "@/i18n";

import { stepTitle } from "./definitionWords";
import type { DraftView } from "./draftView";
import { APPROVAL_STEP } from "./processDefinition";

/** A problem the server found in a draft. */
export interface DefinitionProblem {
  code: string;
  stepKey?: string | null;
  about?: string | null;
}

/** A part of the process the settings panel can show. */
export type Place =
  | { kind: "details" }
  | { kind: "start" }
  | { kind: "steps" }
  | { kind: "step"; key: string }
  | { kind: "roles" }
  | { kind: "approval" };

export interface ProblemLine {
  text: string;
  place: Place;
}

/** What to fix, each said once, with where to fix it. */
export function problemLines(problems: readonly DefinitionProblem[], view: DraftView) {
  const lines = new Map<string, ProblemLine>();
  for (const problem of problems) {
    const text = problemText(problem, view);
    if (!lines.has(text)) lines.set(text, { text, place: placeOf(problem) });
  }
  return [...lines.values()];
}

function problemText({ code, stepKey, about }: DefinitionProblem, view: DraftView): string {
  const key = code === "VALUE_MISSING" ? missingKey(about ?? "") : `processBuilder.problem.${code}`;
  const message = hasMessage(key) ? key : "processBuilder.problem.CANNOT_RUN";
  const isStep =
    about === APPROVAL_STEP || view.definition.steps.some((step) => step.key === about);
  const text = t(message, { about: isStep ? stepTitle(about!, view) : (about ?? "") });
  if (!stepKey) return text;
  return t("processBuilder.problem.ofStep", {
    step: stepTitle(stepKey, view),
    problem: text.charAt(0).toLowerCase() + text.slice(1),
  });
}

/** The words for a value left empty, by the last part of its path that has some. */
function missingKey(path: string): string {
  const [part = "", index, ...rest] = path.split(".");
  if (part === "steps" && index !== undefined) {
    const names = rest.filter((name) => STEP_VALUES.includes(name));
    return `${MISSING}.step.${names[0] ?? "other"}`;
  }
  if (part === "trigger" && index === "fields") return `${MISSING}.formField`;
  if (part === "trigger" && index === "when") return `${MISSING}.condition`;
  if (part === "subject") return `${MISSING}.trigger`;
  return `${MISSING}.${part}`;
}

function placeOf({ code, stepKey, about }: DefinitionProblem): Place {
  if (stepKey) return { kind: "step", key: stepKey };
  const [part] = about?.split(".") ?? [];
  if (code === "VALUE_MISSING" && part === "steps") return { kind: "steps" };
  if ((code === "VALUE_MISSING" && part === "roles") || ROLE_PROBLEMS.includes(code)) {
    return { kind: "roles" };
  }
  if ((code === "VALUE_MISSING" && part === "approval") || code.startsWith("APPROVAL_")) {
    return { kind: "approval" };
  }
  return { kind: "start" };
}

const MISSING = "processBuilder.problem.VALUE_MISSING";
const STEP_VALUES = ["title", "resultForm", "onlyWhen", "due", "startOn", "assignee"];
const ROLE_PROBLEMS = ["ROLE_KEY_USED_TWICE", "PERSON_UNKNOWN"];
