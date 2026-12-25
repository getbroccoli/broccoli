import {
  type GraphQLNamedType,
  getNamedType,
  isEnumType,
  isInterfaceType,
  isObjectType,
  isScalarType,
  isUnionType,
  printType,
} from "graphql";

import type { AgentOperation } from "./catalogue";

/** Room for the first few types of each of several operations asked for by name. */
export const SHORT_RETURNS_LENGTH = 2_000;
/** Room for every type an operation asked for by name usually reaches. */
export const FULL_RETURNS_LENGTH = 20_000;

/** The types an operation answers with, nearest first, as schema text; names those left out past `maxLength`. */
export function returnedTypesOf(operation: AgentOperation, maxLength: number): string {
  if (operation.source === "page_action") {
    return "Null, or the action's own result as plain values.";
  }
  if (operation.source === "file_upload") return operation.returns;
  if (operation.source === "file_download") {
    return "file { name mimeType sizeBytes text }, with text for a short text file only, and a link that saves the file.";
  }
  const { type } = operation.field;
  const parts = [`Returns ${String(type)}`];
  const leftOut: string[] = [];
  let length = parts[0]!.length;
  for (const reached of typesFrom(getNamedType(type))) {
    const text = printType(reached).replaceAll(DESCRIPTIONS, "");
    if (leftOut.length > 0 || length + text.length > maxLength) {
      leftOut.push(reached.name);
      continue;
    }
    parts.push(text);
    length += text.length;
  }
  if (leftOut.length > 0) parts.push(leftOutText(leftOut, maxLength));
  return parts.join("\n");
}

const DESCRIPTIONS = /^\s*"""[\s\S]*?"""\n/gm;
const MAX_NAMES_LEFT_OUT = 20;

function leftOutText(names: string[], maxLength: number): string {
  const shown = names.slice(0, MAX_NAMES_LEFT_OUT).join(", ");
  const more = names.length > MAX_NAMES_LEFT_OUT ? " and more" : "";
  const hint =
    maxLength < FULL_RETURNS_LENGTH ? " Call find_operations with the exact name to see them." : "";
  return `# Not shown: ${shown}${more}.${hint}`;
}

/** `root` and every type its fields reach, breadth first; scalars say enough by their name. */
function typesFrom(root: GraphQLNamedType): Set<GraphQLNamedType> {
  const reached = new Set<GraphQLNamedType>();
  // A Set visits what is added while it is walked, so this ends once no type is new.
  const add = (type: GraphQLNamedType) => {
    if (!isScalarType(type)) reached.add(type);
  };
  add(root);
  for (const type of reached) {
    if (isEnumType(type)) continue;
    if (isUnionType(type)) type.getTypes().forEach(add);
    if (isObjectType(type) || isInterfaceType(type)) {
      for (const field of Object.values(type.getFields())) add(getNamedType(field.type));
    }
  }
  return reached;
}
