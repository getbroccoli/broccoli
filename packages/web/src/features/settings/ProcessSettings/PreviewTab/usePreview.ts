import { useQuery } from "@apollo/client/react";

import { ProcessPreviewDocument, type ProcessPreviewInput } from "@/__generated__/graphql";
import { useDebouncedValue } from "@/lib/useDebouncedValue";

import type { DefinitionDraft } from "../definition";
import type { SampleCase } from "../sampleCase";

/** Plays the draft through the example on the server, which keeps nothing of it. */
export function usePreview(definition: DefinitionDraft, sample: SampleCase) {
  const { firstName, managerId, day } = sample;
  // The text says what to send, so an unchanged example is not played again on every render.
  const inputText = useDebouncedValue(
    JSON.stringify({
      definitionJson: definition,
      day,
      subjectFirstName: firstName,
      managerId,
      recordDatesJson: sample.recordDates,
      valuesJson: sample.values,
      answersJson: sample.answers,
    }),
    PLAY_DELAY_MS,
  );
  const { data, previousData, error } = useQuery(ProcessPreviewDocument, {
    variables: { input: JSON.parse(inputText) as ProcessPreviewInput },
    // A made-up run: nothing of it may reach the cached records.
    fetchPolicy: "no-cache",
  });
  return { result: (data ?? previousData)?.processPreview, failed: Boolean(error) };
}

const PLAY_DELAY_MS = 300;
