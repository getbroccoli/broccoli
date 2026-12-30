import { useQuery } from "@apollo/client/react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useRef } from "react";

import { CreateRecordDocument, RecordListTypeDocument } from "@/__generated__/graphql";
import { recordListsRevision } from "@/apollo";
import { t } from "@/i18n";

import { fieldErrorText } from "../fieldErrorText";
import type { PageFieldError } from "../pageCall";

/**
 * Creates a record of a type from its title alone, for a picker that `offers` it. `canAdd` is false
 * for a viewer who may not create the type; `refusal` says why the last try added nothing. `reset`
 * forgets the last try, and its record if that is still to come.
 */
export function useAddRecord(recordType: string, offers: boolean) {
  // The same request as the page's record lists.
  const types = useQuery(RecordListTypeDocument, { skip: !offers, fetchPolicy: "cache-first" });
  const type = types.data?.recordTypes.find((each) => each.recordType === recordType);
  const [create, { loading, error, payloadError, reset }] = usePayloadMutation(
    CreateRecordDocument,
    {
      // Lists keep their rows out of the cache, so they read again.
      update: (_cache, { data }) => {
        if (data && !data.records.create.error) recordListsRevision(recordListsRevision() + 1);
      },
    },
  );
  const lastTry = useRef(0);
  /** The new record, or null when it was refused or the try was forgotten. */
  const add = async (title: string) => {
    if (!type) return null;
    const input = { recordType, valuesJson: { [type.titleField]: title } };
    const thisTry = ++lastTry.current;
    try {
      const { record } = await create({ variables: { input } });
      return thisTry === lastTry.current ? record : null;
    } catch {
      return null; // `refusal` says why.
    }
  };
  return {
    canAdd: offers && type?.canCreate === true,
    add,
    adding: loading,
    refusal: payloadError || error ? refusalText(payloadError) : null,
    reset: () => {
      lastTry.current++;
      reset();
    },
  };
}

function refusalText(refused: { message: string; fields?: readonly PageFieldError[] } | null) {
  if (refused?.fields?.length)
    return refused.fields.map((field) => fieldErrorText(field)).join(" ");
  return refused?.message || t("appPages.saveFailed");
}
