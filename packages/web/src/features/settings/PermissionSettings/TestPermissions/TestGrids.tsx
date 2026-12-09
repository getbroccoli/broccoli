import { useState } from "react";
import { Checkbox } from "@broccoli/web-sdk/ui";

import type { PermissionSettingsQuery } from "@/__generated__/graphql";
import { t, type MessageKey } from "@/i18n";

import type { PermissionProfile } from "../../cache";
import { fieldLabel, type CatalogField } from "../fieldsLabel";
import { objectLabel } from "../objectLabel";
import { PermissionGrid } from "../PermissionGrid";
import { operationLabel } from "../operationLabels";
import { LIST, SCOPE_LABELS } from "../profileCoverage";
import { gridGrants } from "../profileDraft";
import { type FieldLimits, SCOPES } from "../profileGrid";
import { testGrid, type TestObject, type TestOperation, type TestRow } from "./permissionTest";

type ObjectEntry = PermissionSettingsQuery["permissionProfiles"]["objects"][number];
type OperationEntry = PermissionSettingsQuery["permissionProfiles"]["operations"][number];

type Props = {
  /** The profiles the person holds, as their keys. */
  profileKeys: readonly string[];
  /** How many people each scope reaches from them. */
  reach: readonly { scope: string; people: number }[];
  profiles: readonly PermissionProfile[];
  objects: readonly ObjectEntry[];
  /** Every operation the editor offers, in the server's order: the ones no profile gives show as not allowed. */
  operations: readonly OperationEntry[];
};

/** One read-only grid per object, with Hide no access on by default. */
export function TestGrids({ profileKeys, reach, profiles, objects, operations }: Props) {
  const [hideNoAccess, setHideNoAccess] = useState(true);
  const held = profileKeys.flatMap((key) => {
    const profile = profiles.find((one) => one.key === key);
    return profile
      ? [
          {
            label: profile.label,
            active: profile.active,
            grants: gridGrants(profile.grants),
            operations: profile.operations,
          },
        ]
      : [];
  });
  const catalog = new Map(objects.map((entry) => [entry.object, entry]));
  const grid = testGrid(
    held,
    objects,
    operations.map(({ key }) => key),
  );
  const people = new Map(reach.map(({ scope, people: count }) => [scope, count]));
  const shown = hideNoAccess ? grid.objects.filter(({ reached }) => reached) : grid.objects;
  const shownOperations = hideNoAccess
    ? grid.operations.filter(({ via }) => via.length > 0)
    : grid.operations;

  return (
    <section className="flex flex-col gap-5">
      <label className="flex items-center gap-2 self-start text-sm">
        <Checkbox
          checked={hideNoAccess}
          onCheckedChange={(checked: boolean) => setHideNoAccess(checked)}
        />
        <span>{t("settings.permissions.test.hideNoAccess")}</span>
      </label>
      {shown.length === 0 ? (
        <p className="rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
          {t("settings.permissions.test.noAccess")}
        </p>
      ) : (
        shown.map(({ object, rows }) => {
          const entry = catalog.get(object);
          return entry ? (
            <ObjectTest key={object} entry={entry} rows={rows} reach={people} />
          ) : null;
        })
      )}
      {shownOperations.length > 0 && (
        <Operations operations={shownOperations} catalog={operations} />
      )}
    </section>
  );
}

function ObjectTest({
  entry,
  rows,
  reach,
}: {
  entry: ObjectEntry;
  rows: TestObject["rows"];
  reach: ReadonlyMap<string, number>;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">{objectLabel(entry.object)}</h3>
      <PermissionGrid
        object={entry}
        readOnly={{
          cell: (scope, action) => rows[scope]?.cells[action],
          rowSummary: (scope) => <RowSummary row={rows[scope]} people={reach.get(scope) ?? 0} />,
        }}
      />
      <FieldLimits rows={rows} catalog={entry.fields} />
    </section>
  );
}

/** How many people a row reaches and the profiles it comes through, or nothing when no profile ticks it. */
function RowSummary({ row, people }: { row: TestRow | undefined; people: number }) {
  const via = rowVia(row);
  if (via.length === 0) return null;
  const profiles = LIST.format(via);
  return (
    <span className="text-[11px] font-normal text-muted-foreground">
      {people === 1
        ? t("settings.permissions.test.rowSummaryOne", { profiles })
        : t("settings.permissions.test.rowSummary", { count: String(people), profiles })}
    </span>
  );
}

/** The profiles that grant a row its own ticks; a tick a wider row covers belongs to that row's summary. */
function rowVia(row: TestRow | undefined): string[] {
  if (!row) return [];
  const via = new Set<string>();
  for (const cell of Object.values(row.cells)) {
    if (cell?.granted) cell.via.forEach((label) => via.add(label));
  }
  return [...via];
}

/** The field limits under a grid: View and Edit reach per row, the sensitive fields a grant names, and no Add limit. */
function FieldLimits({
  rows,
  catalog,
}: {
  rows: TestObject["rows"];
  catalog: readonly CatalogField[];
}) {
  const limits = SCOPES.flatMap((scope) => {
    const row = rows[scope];
    if (!row) return [];
    return [
      ...(row.cells.read?.granted
        ? [limitOf(scope, "view", "*", row.fields.sensitiveView, catalog)]
        : []),
      ...(row.cells.update?.granted
        ? [limitOf(scope, "edit", row.fields.edit, row.fields.sensitiveEdit, catalog)]
        : []),
    ];
  });
  if (limits.length === 0) return null;

  return (
    <section className="flex flex-col gap-1.5">
      <h4 className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
        {t("settings.permissions.test.fields")}
      </h4>
      <ul className="flex flex-col gap-1 text-[13px] text-muted-foreground">
        {limits.map(({ scope, column, fields }) => (
          <li key={`${scope}-${column}`}>
            {t("settings.permissions.test.fieldLimit", {
              row: t(SCOPE_LABELS[scope]),
              column: t(column),
              fields,
            })}
          </li>
        ))}
      </ul>
    </section>
  );
}

type FieldLimitLine = {
  scope: (typeof SCOPES)[number];
  column: MessageKey;
  fields: string;
};

function limitOf(
  scope: FieldLimitLine["scope"],
  column: "view" | "edit",
  ordinary: FieldLimits,
  sensitive: readonly string[],
  catalog: readonly CatalogField[],
): FieldLimitLine {
  return {
    scope,
    column:
      column === "view" ? "settings.permissions.column.view" : "settings.permissions.column.edit",
    fields: fieldsText(ordinary, sensitive, catalog),
  };
}

/** A row's field limits as its list shows them: every ordinary field for `"*"`, and each sensitive field marked. */
function fieldsText(
  ordinary: FieldLimits,
  sensitive: readonly string[],
  catalog: readonly CatalogField[],
): string {
  const ordinaryText =
    ordinary === "*"
      ? t("settings.permissions.fields.all")
      : ordinary.length === 0
        ? t("settings.permissions.test.noFields")
        : ordinary.map((name) => labelOf(name, catalog)).join(", ");
  const sensitiveText = sensitive.map((name) =>
    t("settings.permissions.test.sensitive", { field: labelOf(name, catalog) }),
  );
  return [ordinaryText, ...sensitiveText].join(", ");
}

function labelOf(name: string, catalog: readonly CatalogField[]): string {
  const field = catalog.find((one) => one.name === name);
  return field ? fieldLabel(field) : name;
}

/** The operations a person's profiles give, with the profiles that give each; one nobody gives says not allowed. */
function Operations({
  operations,
  catalog,
}: {
  operations: readonly TestOperation[];
  catalog: readonly OperationEntry[];
}) {
  const entries = new Map(catalog.map((entry) => [entry.key, entry]));
  const operationText = (key: string) => {
    const entry = entries.get(key);
    return entry ? operationLabel(entry) : key;
  };
  return (
    <section className="flex flex-col gap-1.5">
      <h4 className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
        {t("settings.permissions.test.operations")}
      </h4>
      <ul className="flex flex-col gap-1 text-[13px] text-muted-foreground">
        {operations.map(({ key, via }) => (
          <li key={key}>
            {via.length === 0
              ? t("settings.permissions.test.operationNotAllowed", {
                  operation: operationText(key),
                })
              : t("settings.permissions.test.operation", {
                  operation: operationText(key),
                  via: LIST.format(via),
                })}
          </li>
        ))}
      </ul>
    </section>
  );
}
