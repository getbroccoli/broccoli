import {
  type DefinitionProblemCode,
  definitionProblemsOf,
  type DefinitionProblem,
} from "./definitionProblems";
import { definitionSchema } from "./definitionSchema";
import {
  parseProcessDefinition,
  PROCESS_DEFINITION_SCHEMA_VERSION,
  type ProcessCatalog,
  type ProcessDefinition,
} from "./processDefinition";

/** What stops a draft from being published, and the step to fix; null when it is not one step's. */
export interface DraftProblem {
  code:
    | DefinitionProblemCode
    | "VALUE_MISSING"
    | "EVENT_UNKNOWN"
    | "PERSON_UNKNOWN"
    | "TEXT_VALUE_UNKNOWN"
    | "CANNOT_RUN";
  stepKey: string | null;
  /** The value it is about: a field's path in the definition, or the name that is unknown. */
  about: string | null;
}

/** A draft that can be published, or everything that stops it. */
export type DraftCheck =
  { definition: ProcessDefinition; problems: [] } | { definition: null; problems: DraftProblem[] };

/** Checks a draft the way publishing does, naming every problem instead of the first. */
export function checkDraft(draft: unknown, catalog: ProcessCatalog): DraftCheck {
  const shape = definitionSchema.safeParse(draft);
  if (!shape.success) {
    return refused(shape.error.issues.map(({ path }) => missingValue(draft, path)));
  }
  const definition: ProcessDefinition = shape.data;
  const { trigger } = definition;
  if (trigger.kind === "on_event" && !Object.hasOwn(catalog.triggeringEvents, trigger.event)) {
    return refused([{ code: "EVENT_UNKNOWN", stepKey: null, about: trigger.event }]);
  }
  const problems = [
    ...definitionProblemsOf(definition, catalog).map(withoutMessage),
    ...unknownTextValues(definition),
  ];
  if (problems.length > 0) return refused(problems);
  try {
    return {
      definition: parseProcessDefinition(PROCESS_DEFINITION_SCHEMA_VERSION, draft, catalog),
      problems: [],
    };
  } catch (error) {
    const about = error instanceof Error ? error.message : null;
    return refused([{ code: "CANNOT_RUN", stepKey: null, about }]);
  }
}

function refused(problems: DraftProblem[]): DraftCheck {
  return { definition: null, problems };
}

function withoutMessage({ code, stepKey, about }: DefinitionProblem): DraftProblem {
  return { code, stepKey, about };
}

/** Values in curly brackets a task's text names that nothing fills in, such as a mistyped question. */
function unknownTextValues({ trigger, steps }: ProcessDefinition): DraftProblem[] {
  const answers = trigger.kind === "on_form" ? trigger.fields.map(({ key }) => key) : [];
  const isFilled = (value: string) =>
    value === "{firstName}" ||
    (trigger.kind === "on_event" && value.startsWith("{event.")) ||
    answers.some((key) => value === `{event.${key}}`);
  return steps.flatMap((step) => {
    if (step.kind !== "task") return [];
    const text = `${step.task.title}\n${step.task.description ?? ""}`;
    const unknown = new Set(text.match(/\{[^{}\n]*\}/g)?.filter((value) => !isFilled(value)));
    return [...unknown].map((about) => ({
      code: "TEXT_VALUE_UNKNOWN" as const,
      stepKey: step.key,
      about,
    }));
  });
}

function missingValue(draft: unknown, path: readonly PropertyKey[]): DraftProblem {
  const [list, index] = path;
  const steps = (draft as { steps?: { key?: unknown }[] } | null)?.steps;
  const key = list === "steps" && typeof index === "number" ? steps?.[index]?.key : null;
  return {
    code: "VALUE_MISSING",
    stepKey: typeof key === "string" ? key : null,
    about: path.map(String).join("."),
  };
}
