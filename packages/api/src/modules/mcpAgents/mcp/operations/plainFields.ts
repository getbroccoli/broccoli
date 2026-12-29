import {
  type FieldNode,
  type GraphQLField,
  type GraphQLNamedType,
  getNamedType,
  type InlineFragmentNode,
  isInterfaceType,
  isLeafType,
  isObjectType,
  isRequiredArgument,
  isUnionType,
  Kind,
  type SelectionNode,
  type SelectionSetNode,
} from "graphql";

/**
 * The plain fields of `type`, `levels` deep, where a page of results (`edges { node }`) counts as
 * one level. Leaves out fields that need an argument and pages inside a page.
 */
export function plainFieldsOf(type: GraphQLNamedType, levels: number): SelectionNode[] {
  if (isUnionType(type)) return unionFields(type.getTypes(), levels);
  if (!isObjectType(type) && !isInterfaceType(type)) return [];
  const isPage = isPageType(type);
  return Object.values(type.getFields()).flatMap((field) => {
    if (needsArgument(field)) return [];
    const fieldType = getNamedType(field.type);
    if (isLeafType(fieldType)) return [fieldNode(field.name)];
    if (isPage && field.name === "edges") return [edgesNode(fieldType, levels)];
    if (levels === 1 && !isPage) return [];
    return withSelection(field.name, plainFieldsOf(fieldType, levels - 1));
  });
}

/**
 * What Broccoli always reads from a write's payload: why it was refused, and the ids it names or
 * its records have, so a write saved in part is never told as a plain success.
 */
export function receiptFieldsOf(type: GraphQLNamedType): SelectionNode[] {
  if (!isObjectType(type)) return [];
  return Object.values(type.getFields()).flatMap((field) => {
    if (needsArgument(field)) return [];
    const fieldType = getNamedType(field.type);
    if (field.name === "error") return withSelection("error", plainFieldsOf(fieldType, 2));
    if (isLeafType(fieldType)) return isIdName(field.name) ? [fieldNode(field.name)] : [];
    return withSelection(field.name, rowIdsOf(fieldType));
  });
}

/** A row's own ids, or those of the records it holds, such as `skipped { employee { id } }`. */
function rowIdsOf(row: GraphQLNamedType): SelectionNode[] {
  const ownIds = directIdsOf(row);
  if (ownIds.length > 0 || !isObjectType(row)) return ownIds;
  return Object.values(row.getFields())
    .filter((field) => !needsArgument(field))
    .flatMap((field) => withSelection(field.name, directIdsOf(getNamedType(field.type))));
}

/** A record's `id` alone, or the ids it names when it has none. */
function directIdsOf(type: GraphQLNamedType): SelectionNode[] {
  if (!isObjectType(type)) return [];
  if ("id" in type.getFields()) return [fieldNode("id")];
  return Object.values(type.getFields())
    .filter((field) => isIdName(field.name) && !needsArgument(field))
    .filter((field) => isLeafType(getNamedType(field.type)))
    .map((field) => fieldNode(field.name));
}

/** Whether a field names a record or a list of them, such as `id`, `recordId` or `refusedIds`. */
export function isIdName(name: string): boolean {
  return name === "id" || /Ids?$/.test(name);
}

export function fieldNode(name: string, selections?: readonly SelectionNode[]): FieldNode {
  return {
    kind: Kind.FIELD,
    name: { kind: Kind.NAME, value: name },
    ...(selections && { selectionSet: selectionSetOf(selections) }),
  };
}

export function selectionSetOf(selections: readonly SelectionNode[]): SelectionSetNode {
  return { kind: Kind.SELECTION_SET, selections };
}

function withSelection(name: string, selections: SelectionNode[]): FieldNode[] {
  return selections.length > 0 ? [fieldNode(name, selections)] : [];
}

function edgesNode(edgeType: GraphQLNamedType, levels: number): FieldNode {
  const node = isObjectType(edgeType) ? edgeType.getFields().node : undefined;
  const nodeFields = node ? plainFieldsOf(getNamedType(node.type), levels) : [];
  return fieldNode("edges", [
    fieldNode("node", nodeFields.length > 0 ? withoutPages(node!, nodeFields) : undefined),
  ]);
}

/** Drops the pages the records of `node` hold: each record would read its own. */
export function withoutPages(
  node: GraphQLField<unknown, unknown>,
  selections: SelectionNode[],
): SelectionNode[] {
  const type = getNamedType(node.type);
  if (!isObjectType(type)) return selections;
  return selections.filter(
    (selection) =>
      selection.kind !== Kind.FIELD ||
      selection.name.value === "__typename" ||
      !isPageType(getNamedType(type.getFields()[selection.name.value]!.type)),
  );
}

/** Each member's own fields; a name two members give different types can't be read from both. */
function unionFields(members: readonly GraphQLNamedType[], levels: number): SelectionNode[] {
  const typeByName = new Map<string, string>();
  return [
    fieldNode("__typename"),
    ...members.flatMap((member): InlineFragmentNode[] => {
      const fields = isObjectType(member) ? member.getFields() : {};
      const selections = plainFieldsOf(member, levels).filter((selection) => {
        if (selection.kind !== Kind.FIELD) return false;
        const name = selection.name.value;
        const type = String(fields[name]?.type);
        if (!typeByName.has(name)) typeByName.set(name, type);
        return typeByName.get(name) === type;
      });
      if (selections.length === 0) return [];
      return [
        {
          kind: Kind.INLINE_FRAGMENT,
          typeCondition: {
            kind: Kind.NAMED_TYPE,
            name: { kind: Kind.NAME, value: member.name },
          },
          selectionSet: selectionSetOf(selections),
        },
      ];
    }),
  ];
}

export function isPageType(type: GraphQLNamedType): boolean {
  return isObjectType(type) && "edges" in type.getFields();
}

function needsArgument(field: GraphQLField<unknown, unknown>): boolean {
  return field.args.some(isRequiredArgument);
}
