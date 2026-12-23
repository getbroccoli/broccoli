import type { SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

import { and, or, sql } from "../db";
import type { Tx } from "../db";
import {
  inRecordScope,
  type PermissionObject,
  type RecordAction,
  type RecordScope,
  type RecordValue,
  type SecurityContext,
} from "../security";
import type { RecordProperty, RecordPropertyValue } from "./recordTypeRegistration";

/** A registered property's reach for one action: each value's scope and the unnamed sensitive scope. */
export interface RecordPropertyReach {
  /** Every registered value with the scope its grants reach for the action. */
  values: readonly (RecordPropertyValue & { scope: RecordScope })[];
  /** The scope reaching null, unregistered or gone records; only the owner not acting and system reach it. */
  unnamedScope: RecordScope;
  /** The scope for a record's current value; null, missing or unregistered values use `unnamedScope`. */
  scopeOf(value: string | null | undefined): RecordScope;
  /** The scope of a record with this value shared this way; `scopeOf` when its sharing is null. */
  sharedScopeOf(value: string | null | undefined, sharing: string | null | undefined): RecordScope;
  /** The SQL condition a listed row meets for the action, before paging. */
  condition(valueExpression: SQL, subjectExpression: SQL | AnyPgColumn): SQL;
}

/** The registered values of a property: static for module types, loaded live for core types. */
export function recordPropertyValues(
  property: RecordProperty,
  tx?: Tx,
): Promise<readonly RecordPropertyValue[]> {
  return property.values !== undefined ? Promise.resolve(property.values) : property.loadValues(tx);
}

/**
 * The record value of a property's record: the registered value's sensitivity, or a sensitive
 * unnamed value when it is missing or unregistered.
 */
export function recordValueOf(
  property: Pick<RecordProperty, "name">,
  values: readonly RecordPropertyValue[],
  value: string | null | undefined,
): RecordValue {
  const registered = value == null ? undefined : values.find((each) => each.value === value);
  return registered
    ? { property: property.name, value: registered.value, sensitive: registered.sensitive }
    : { property: property.name, value: "", sensitive: true, unregistered: true };
}

/** Each distinct value's scope for the action, read once from the caller's grants. */
export async function recordPropertyReach(
  ctx: SecurityContext,
  property: RecordProperty,
  object: PermissionObject,
  action: RecordAction,
): Promise<RecordPropertyReach> {
  const registered = await recordPropertyValues(property);
  const values = await Promise.all(
    registered.map(async (each) => ({
      ...each,
      scope: await ctx.recordValueScope(object, action, {
        property: property.name,
        value: each.value,
        sensitive: each.sensitive,
      }),
    })),
  );
  const unnamedScope = await ctx.recordValueScope(object, action, {
    property: property.name,
    value: "",
    sensitive: true,
    unregistered: true,
  });
  const scopeOf = (value: string | null | undefined): RecordScope =>
    (value == null ? undefined : values.find((each) => each.value === value)?.scope) ??
    unnamedScope;
  // Sharing decides who reads a record; changing it stays with the grants.
  const sharing = action === "read" ? property.sharing : undefined;
  const sharedScopes = await sharing?.scopesOf(ctx);
  return {
    values,
    unnamedScope,
    scopeOf,
    sharedScopeOf: (value, way) => {
      const scope = scopeOf(value);
      if (scope === "all" || way == null || !sharedScopes) return scope;
      return sharedScopes.get(way) ?? "none";
    },
    condition: (valueExpression, subjectExpression) => {
      const conditionFor = (reached: typeof values, unnamed: RecordScope) =>
        conditionOf(reached, unnamed, valueExpression, subjectExpression);
      if (!sharing || !sharedScopes) return conditionFor(values, unnamedScope);
      const ways = [...sharedScopes].filter(([, scope]) => scope !== "none");
      return or(
        and(sql`${sharing.expression} is null`, conditionFor(values, unnamedScope)),
        conditionFor(values.map(onlyAll), onlyAll({ scope: unnamedScope }).scope),
        ...ways.map(([way, scope]) =>
          and(sql`${sharing.expression} = ${way}`, inRecordScope(scope, subjectExpression)),
        ),
      )!;
    },
  };
}

/** The readable condition a list, count or group query adds before paging. */
export async function readableConditionOf(
  ctx: SecurityContext,
  source: {
    scope: { object: PermissionObject; subject?: AnyPgColumn };
    property?: RecordProperty;
  },
): Promise<SQL> {
  // Without a subject column every record is about nobody, which every read grant reaches.
  const subject = source.scope.subject ?? sql`null::uuid`;
  if (source.property) {
    const reach = await recordPropertyReach(ctx, source.property, source.scope.object, "read");
    return reach.condition(source.property.expression, subject);
  }
  return inRecordScope(await ctx.recordScope(source.scope.object, "read"), subject);
}

/** The same reach without the grants on fewer than all, which a shared record does not follow. */
function onlyAll<T extends { scope: RecordScope }>(reached: T): T {
  return reached.scope === "all" ? reached : { ...reached, scope: "none" };
}

/** OR over each reached value and the unnamed sensitive scope for null or unregistered values. */
function conditionOf(
  values: readonly (RecordPropertyValue & { scope: RecordScope })[],
  unnamedScope: RecordScope,
  valueExpression: SQL,
  subjectExpression: SQL | AnyPgColumn,
): SQL {
  const terms: SQL[] = values.flatMap(({ value, scope }) =>
    scope === "none"
      ? []
      : [and(sql`${valueExpression} = ${value}`, inRecordScope(scope, subjectExpression))!],
  );
  if (unnamedScope !== "none") {
    const registered = values.map(({ value }) => value);
    const unnamed =
      registered.length === 0
        ? sql`true`
        : sql`(${valueExpression} is null or ${valueExpression} not in (${sql.join(
            registered.map((value) => sql`${value}`),
            sql`, `,
          )}))`;
    terms.push(and(unnamed, inRecordScope(unnamedScope, subjectExpression))!);
  }
  if (terms.length === 0) return sql`false`;
  return terms.length === 1 ? terms[0]! : or(...terms)!;
}
