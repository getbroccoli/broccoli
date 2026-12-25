import { useCallback, useRef } from "react";

import type { ListField } from "./listField";
import { useMountFields } from "./pageCall";
import type { PageRecord } from "./usePageRecord";

/**
 * Mounts the form's fields, and lets a form saved explicitly first commit each visible money
 * draft. Gives each money field the callback its editor registers its commit with.
 */
export function useMoneyCommits(
  form: object,
  path: string | undefined,
  record: PageRecord,
  asYouGo: boolean,
) {
  const moneyEditors = useRef(new Map<string, () => boolean>());
  const reportValidity = useCallback(
    () => [...moneyEditors.current.values()].every((commit) => commit()),
    [],
  );
  const fields = record.status === "ready" ? record.fields : [];
  useMountFields(
    form,
    path,
    fields.map(({ name }) => name),
    asYouGo ? undefined : reportValidity,
  );
  return ({ kind, name }: ListField) =>
    asYouGo || kind !== "MONEY"
      ? undefined
      : (commit: (() => boolean) | null) => {
          if (commit) moneyEditors.current.set(name, commit);
          else moneyEditors.current.delete(name);
        };
}
