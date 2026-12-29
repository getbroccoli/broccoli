import { useQuery } from "@apollo/client/react";

import { ProcessDefinitionProblemsDocument } from "@/__generated__/graphql";
import { useDebouncedValue } from "@/lib/useDebouncedValue";

import { type DraftView, type ProblemLine, problemLines } from "../definition";

export interface Problems {
  /** What to fix; undefined until the draft was checked once. */
  lines: ProblemLine[] | undefined;
  failed: boolean;
}

/** What to fix before the draft can be published, checked again a moment after each change. */
export function useProblemLines(view: DraftView): Problems {
  const definitionJson = useDebouncedValue(view.definition, CHECK_DELAY_MS);
  const { data, previousData, error } = useQuery(ProcessDefinitionProblemsDocument, {
    variables: { definitionJson },
    // The answer belongs to one version of the text, never to a stored record.
    fetchPolicy: "no-cache",
  });
  const problems = (data ?? previousData)?.processDefinitionProblems;
  return { lines: problems && problemLines(problems, view), failed: Boolean(error) };
}

const CHECK_DELAY_MS = 400;
