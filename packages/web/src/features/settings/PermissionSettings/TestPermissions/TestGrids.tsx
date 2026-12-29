import { useState } from "react";
import { Checkbox } from "@getbroccoli/web-sdk/ui";

import type { PermissionSettingsQuery } from "@/__generated__/graphql";
import { t, type MessageKey } from "@/i18n";

import type { PermissionProfile } from "../../cache";
import { fieldLabel, type CatalogField } from "../fieldsLabel";
import { fullObjectLabel } from "../objectLabel";
import { PermissionGrid } from "../PermissionGrid";
import { operationNameOf } from "../operationLabels";
import { LIST, SCOPE_LABELS } from "../profileCoverage";
import { gridGrants } from "../profileDraft";
import { type RowFields, type Scope, SCOPES } from "../profileGrid";
import {
  testGrid,
  type TestLimit,
  type TestObject,
  type TestOperation,
  type TestRow,
} from "./permissionTest";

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
        shown.map((test) => {
          const entry = catalog.get(test.object);
          return entry ? (
            <ObjectTest
              key={test.object}
              entry={entry}
              test={test}
              hideNoAccess={hideNoAccess}
              reach={people}
            />
          ) : null;
        })
      )}
      {shown.length > 0 && (
        <p className="text-[13px] text-muted-foreground">
          {t("settings.permissions.test.greyTick")}
        </p>
      )}
      {shownOperations.length > 0 && (
        <Operations operations={shownOperations} catalog={operations} />
      )}
    </section>
  );
}

function ObjectTest({
  entry,
  test,
  hideNoAccess,
  reach,
}: {
  entry: ObjectEntry;
  test: TestObject;
  hideNoAccess: boolean;
  reach: ReadonlyMap<string, number>;
}) {
  const { rows } = test;
  const scopes = hideNoAccess ? test.shown : SCOPES;
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">{fullObjectLabel(entry.object)}</h3>
      <PermissionGrid
        object={entry}
        readOnly={{
          rows: scopes,
          cell: (scope, action) => rows[scope]?.cells[action],
          rowSummary: (scope) => (
            <RowSummary scope={scope} row={rows[scope]} people={reach.get(scope) ?? 0} />
          ),
        }}
      />
      <FieldLimits rows={rows} scopes={scopes} catalog={entry.fields} />
    </section>
  );
}

/** How many people a row reaches and the profiles that tick it; Self names only its profiles, and a row of grey ticks only its people. */
function RowSummary({
  scope,
  row,
  people,
}: {
  scope: Scope;
  row: TestRow | undefined;
  people: number;
}) {
  const via = rowVia(row);
  if (scope === "self" && via.length === 0) return null;
  const profiles = LIST.format(via);
  const count =
    people === 1
      ? t("settings.permissions.test.peopleOne")
      : t("settings.permissions.test.people", { count: String(people) });
  if (scope === "self") return <RowNote text={t("settings.permissions.test.via", { profiles })} />;
  if (via.length === 0) return <RowNote text={count} />;
  return <RowNote text={t("settings.permissions.test.rowSummary", { people: count, profiles })} />;
}

function RowNote({ text }: { text: string }) {
  return <span className="text-[11px] font-normal text-muted-foreground">{text}</span>;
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

const LIMIT_COLUMNS: Record<TestLimit["kind"], MessageKey> = {
  request: "settings.permissions.column.add",
  edit: "settings.permissions.column.edit",
  sensitiveView: "settings.permissions.column.view",
};

/** The field limits under a grid: "Edit · Self (Employee): first name, …", a sensitive field only a View names, and a Self Add that is a request. */
function FieldLimits({
  rows,
  scopes,
  catalog,
}: {
  rows: TestObject["rows"];
  scopes: readonly Scope[];
  catalog: readonly CatalogField[];
}) {
  const limits = scopes.flatMap((scope) => {
    const row = rows[scope];
    return row ? row.limits.map((limit) => ({ scope, limit, fields: row.fields })) : [];
  });
  if (limits.length === 0) return null;

  return (
    <section className="flex flex-col gap-1.5">
      <h4 className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
        {t("settings.permissions.test.fields")}
      </h4>
      <ul className="flex flex-col gap-1 text-[13px] text-muted-foreground">
        {limits.map(({ scope, limit, fields }) => (
          <li key={`${scope}-${limit.kind}`}>
            <span className="font-medium text-foreground">
              {t("settings.permissions.test.fieldLimit", {
                column: t(LIMIT_COLUMNS[limit.kind]),
                row: t(SCOPE_LABELS[scope]),
                profiles: LIST.format(limit.via),
              })}
            </span>{" "}
            {limitText(limit, fields, catalog)}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What a line says: a request, the Edit's ordinary and sensitive fields, or the sensitive fields a View names. */
function limitText(limit: TestLimit, fields: RowFields, catalog: readonly CatalogField[]): string {
  if (limit.kind === "request") return t("settings.permissions.test.asRequest");
  if (limit.kind === "sensitiveView") {
    const viewOnly = fields.sensitiveView.filter((name) => !fields.sensitiveEdit.includes(name));
    return LIST.format(viewOnly.map((name) => labelOf(name, catalog)));
  }
  const ordinary =
    fields.edit === "*"
      ? t("settings.permissions.test.everyField")
      : fields.edit.length === 0
        ? t("settings.permissions.test.noFields")
        : fields.edit.map((name) => labelOf(name, catalog)).join(", ");
  return LIST.format([ordinary, ...fields.sensitiveEdit.map((name) => labelOf(name, catalog))]);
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
                  operation: operationNameOf(key, catalog),
                })
              : t("settings.permissions.test.operation", {
                  operation: operationNameOf(key, catalog),
                  via: LIST.format(via),
                })}
          </li>
        ))}
      </ul>
    </section>
  );
}
