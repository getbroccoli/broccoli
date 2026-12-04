import type { RecordListFilter } from "@broccoli/web-sdk/pages";

import type { RecordFieldFilter } from "@/__generated__/graphql";

/** A page's list condition in the shape the record port's `records` query takes. */
export function portFilterOf({
  field,
  equals,
  in: inValues,
  isEmpty,
  from,
  to,
  contains,
  isMe,
}: RecordListFilter): RecordFieldFilter {
  return {
    field,
    equalsJson: equals,
    inJson: inValues,
    isEmpty,
    fromJson: from,
    toJson: to,
    contains,
    isMe,
  };
}
