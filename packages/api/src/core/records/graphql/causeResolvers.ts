import { isEnumType, type GraphQLNamedType } from "graphql";

import type { Resolvers } from "../../graphql";

/** Why a change happened: the merged enum's values, its key and the words the module that declared it gave. */
export function causeResolvers(
  labels: Readonly<Record<string, string>>,
): Pick<Resolvers, "RecordChangeCause"> {
  return {
    RecordChangeCause: {
      // A module may add its kind to the enum's SDL, so the merged schema, not core's file, lists it.
      kind: (cause, _args, _context, info) =>
        causeKindIsInEnum(info.schema.getType("RecordChangeCauseKind"), cause.kind)
          ? cause.kind
          : "UNKNOWN",
      key: (cause) => cause.kind,
      label: (cause) => labels[cause.kind] ?? null,
    },
  };
}

/** Whether the merged schema's cause enum has this kind; a module may add one to its SDL. */
function causeKindIsInEnum(type: GraphQLNamedType | undefined, kind: string): boolean {
  return (
    type !== undefined && isEnumType(type) && type.getValues().some((value) => value.value === kind)
  );
}
