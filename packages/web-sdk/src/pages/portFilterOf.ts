import type { RecordListFilter } from "./pageCatalog";

/** A list condition as the record port's list input takes it, its values in JSON. */
export interface PortFilter {
  field: string;
  equalsJson?: unknown;
  inJson?: unknown[];
  notInJson?: unknown[];
  isEmpty?: boolean;
  fromJson?: unknown;
  toJson?: unknown;
  contains?: string;
  isMe?: boolean;
}

/** A page's list condition in the shape the record port's list input takes. */
export function portFilterOf({
  field,
  equals,
  in: inValues,
  notIn: notInValues,
  isEmpty,
  from,
  to,
  contains,
  isMe,
}: RecordListFilter): PortFilter {
  return {
    field,
    equalsJson: equals,
    inJson: inValues,
    notInJson: notInValues,
    isEmpty,
    fromJson: from,
    toJson: to,
    contains,
    isMe,
  };
}
