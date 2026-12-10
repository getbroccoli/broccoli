import { use, useState } from "react";

import { PageCall, type PageFieldError } from "./pageCall";

/** A form's fields' errors from the page's last refusal, each until its field changes. */
export type FieldErrors = {
  /** The error the last refusal named for `name`, unless the field changed after it. */
  errorOf: (name: string) => PageFieldError | undefined;
  /** Notes that a field changed, which takes its error away until the next refusal. */
  markChanged: (name: string) => void;
};

/** Names changed since a refusal, with the refusal they were changed after. */
type Changes = { errors: readonly PageFieldError[]; names: ReadonlySet<string> };

/** The page's field errors for a form, each shown until its own field changes. */
export function useFieldErrors(): FieldErrors {
  const { fieldErrors } = use(PageCall);
  // A new refusal arrives as a new list, whose fields all show their error again.
  const [changes, setChanges] = useState<Changes>({ errors: fieldErrors, names: NO_NAMES });
  const changed = changes.errors === fieldErrors ? changes.names : NO_NAMES;
  return {
    errorOf: (name) =>
      changed.has(name) ? undefined : fieldErrors.find((error) => error.field === name),
    markChanged: (name) => setChanges({ errors: fieldErrors, names: new Set(changed).add(name) }),
  };
}

const NO_NAMES: ReadonlySet<string> = new Set();
