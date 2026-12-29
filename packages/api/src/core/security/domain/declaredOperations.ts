import { z } from "zod";
import type { Operation } from "@getbroccoli/sdk/security";

import { checkEach, isNamespacedBy, moduleProblem } from "../../../utils";
import type { PermissionObjectProperty } from "./permissionObjectProperty";

/** A module of the build and what its manifest declares about permissions, unchecked. */
export interface GrantingModule {
  id: string;
  /** Its root grants, each naming the built-in profile it joins. */
  grants?: unknown;
  /** Its `permissions`: grants by built-in profile, its own profiles and its operations. */
  permissions?: unknown;
  /** The permission objects of its record types; the ones named `<module id>.<name>` are its own. */
  objects?: readonly string[];
  /** Each permission object's registered property with its static values, by object. */
  properties?: Readonly<Record<string, PermissionObjectProperty>>;
}

/** An operation a module declares, with the module that declares it, for the editor's catalog. */
export interface DeclaredOperation {
  key: Operation;
  module: string;
  label: string;
  description: string;
}

/** The operations every module declares, each with its module, keyed, once, with a label and a description. */
export function declaredOperations(modules: readonly GrantingModule[]): DeclaredOperation[] {
  return checkEach(modules, parseModuleOperations).flat();
}

/** A declared item's key for errors, or its position when it has none. */
export function keyOf(declared: unknown, index: number): string {
  const key = (declared as { key?: unknown } | null)?.key;
  return typeof key === "string" ? key : `#${index + 1}`;
}

/** Names the first property that does not parse, or `whole` when the item itself does not. */
export function invalidShape(
  moduleId: string,
  named: string,
  error: z.ZodError,
  whole: string,
): Error {
  const property = error.issues[0]!.path.join(".") || whole;
  return moduleProblem(moduleId, `${named} has an invalid ${property}`);
}

const operationSchema = z.object({
  key: z.string(),
  label: z.string().min(1),
  description: z.string().min(1),
});

/** The operations a module declares, each keyed its module, once, with a label and a description. */
function parseModuleOperations(module: GrantingModule): DeclaredOperation[] {
  const { permissions } = module;
  if (permissions === undefined) return [];
  if (typeof permissions !== "object" || permissions === null || Array.isArray(permissions)) {
    throw moduleProblem(module.id, `permissions must be an object`);
  }
  const { operations } = permissions as { operations?: unknown };
  if (operations === undefined) return [];
  if (!Array.isArray(operations)) {
    throw moduleProblem(module.id, `permissions.operations must be a list of operations`);
  }
  const keys = new Set<string>();
  return checkEach(operations as unknown[], (operation, index) => {
    const named = `operation ${keyOf(operation, index)}`;
    const parsed = operationSchema.safeParse(operation);
    if (!parsed.success) throw invalidShape(module.id, named, parsed.error, "operation");
    const { key, label, description } = parsed.data;
    const name = key.slice(module.id.length + 1);
    if (!isNamespacedBy(module.id, key) || !/^[A-Z][A-Z0-9_]*$/.test(name)) {
      throw moduleProblem(
        module.id,
        `${named} must be keyed ${module.id}.<NAME>, NAME in capitals`,
      );
    }
    if (keys.has(key)) throw moduleProblem(module.id, `${named} is declared twice`);
    keys.add(key);
    return { key: `${module.id}.${name}`, module: module.id, label, description };
  });
}
