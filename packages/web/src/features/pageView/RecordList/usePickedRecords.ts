// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- Chips may pick records of several types, and one rendered query reads only one.
import { useApolloClient } from "@apollo/client/react";
import { useCache } from "@getbroccoli/web-sdk/data";
import type { FilterChip, FilterFieldOption } from "@getbroccoli/web-sdk/ui";
import { useEffect, useState } from "react";

import { RecordListLinkedTitlesDocument } from "@/__generated__/graphql";

import { cachedRecordTitle } from "./cache";
import type { ListField } from "../listField";
import { pickedRecordIdsOf, pickedRecordOptions, type RecordNameRead } from "./pickedRecordOptions";

/**
 * The records each link field's chips pick, by name. Names no picker cached, as after a reload,
 * are read from the server.
 */
export function usePickedRecords(
  fields: readonly ListField[],
  chips: readonly FilterChip[],
): (field: ListField) => FilterFieldOption[] {
  const client = useApolloClient();
  const cache = useCache();
  const [reads, setReads] = useState<ReadonlyMap<string, RecordNameRead>>(new Map());
  const missing = fields.flatMap(({ kind, name, to }) => {
    if (kind !== "LINK" || !to) return [];
    const ids = pickedRecordIdsOf(chips, name).filter(
      (id) => !reads.has(readKey(to, id)) && cachedRecordTitle(cache, to, id) === null,
    );
    return ids.length > 0 ? [{ recordType: to, ids }] : [];
  });
  const missingKey = JSON.stringify(missing);
  useEffect(() => {
    // Apollo joins a request still on its way when the others' answers run this again.
    for (const variables of JSON.parse(missingKey) as typeof missing) {
      const finish = (read: RecordNameRead) =>
        setReads(
          (current) =>
            new Map([
              ...current,
              ...variables.ids.map((id) => [readKey(variables.recordType, id), read] as const),
            ]),
        );
      client.query({ query: RecordListLinkedTitlesDocument, variables }).then(
        () => finish("answered"),
        () => finish("failed"),
      );
    }
  }, [client, missingKey]);
  const chipsKey = JSON.stringify(chips);
  useEffect(() => {
    const retryFailed = () =>
      setReads((current) => new Map([...current].filter(([, read]) => read !== "failed")));
    window.addEventListener("online", retryFailed);
    return () => {
      window.removeEventListener("online", retryFailed);
      // Changed chips ask again too.
      retryFailed();
    };
  }, [chipsKey]);
  return ({ name, to }) =>
    to
      ? pickedRecordOptions(
          pickedRecordIdsOf(chips, name),
          (id) => cachedRecordTitle(cache, to, id),
          (id) => reads.get(readKey(to, id)),
        )
      : [];
}

function readKey(recordType: string, id: string): string {
  return JSON.stringify([recordType, id]);
}
