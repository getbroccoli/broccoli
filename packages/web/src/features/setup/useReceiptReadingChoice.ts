import { useState } from "react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";

import { type AiStepQuery, SetReceiptReadingDocument } from "@/__generated__/graphql";

/**
 * The owner's answer to reading receipts with AI: what is stored, or ticked where setup suggests
 * it. Nothing is stored until `save`, or until the owner's account is created with it.
 */
export function useReceiptReadingChoice(ai: AiStepQuery["setup"]["ai"] | undefined) {
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [setReceiptReading, { error, payloadError }] =
    usePayloadMutation(SetReceiptReadingDocument);
  const checked = chosen ?? (ai?.receiptReading.allowed || ai?.suggestsReceiptReading) ?? false;

  const save = async () => {
    // Choosing Broccoli AI ends the suggestion, so a retry must keep the answer the owner saw.
    setChosen(checked);
    // Sent even when it looks unchanged: an earlier save may have been stored but its reply lost.
    await setReceiptReading({ variables: { input: { allowed: checked } } });
  };

  return { checked, choose: setChosen, save, failed: Boolean(error || payloadError) };
}
