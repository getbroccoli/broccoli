import { useQuery } from "@apollo/client/react";
import { UserSwitch } from "@phosphor-icons/react";
import { useNavigate, useRouteContext, useSearch } from "@tanstack/react-router";
import { Button, Skeleton } from "@broccoli/web-sdk/ui";

import {
  type PermissionSettingsQuery,
  PermissionTestDocument,
  type PermissionTestQuery,
} from "@/__generated__/graphql";
import { useActAs } from "@/features/actingAs";
import { EmployeeSearch, type PersonOption, personName } from "@/features/employees";
import { t } from "@/i18n";

import type { PermissionProfile } from "../../cache";
import { LIST } from "../profileCoverage";
import { PermissionCheck } from "../PermissionCheck";
import { TestGrids } from "./TestGrids";

type ObjectEntry = PermissionSettingsQuery["permissionProfiles"]["objects"][number];
type OperationEntry = PermissionSettingsQuery["permissionProfiles"]["operations"][number];
type TestedPerson = NonNullable<PermissionTestQuery["employee"]>;
type PermissionTest = NonNullable<TestedPerson["permissionTest"]>;

type Props = {
  profiles: readonly PermissionProfile[];
  objects: readonly ObjectEntry[];
  operations: readonly OperationEntry[];
};

/** Settings → Permissions → Test permissions: pick a person and see what their profiles let them see and do. */
export function TestPermissions({ profiles, objects, operations }: Props) {
  const { person: personId } = useSearch({ from: "/_authenticated/settings/permissions" });
  const navigate = useNavigate({ from: "/settings/permissions" });
  const { data, error, refetch } = useQuery(PermissionTestDocument, {
    variables: { id: personId },
    skip: personId === "",
    fetchPolicy: "cache-and-network",
  });
  const person = personId === "" ? null : (data?.employee ?? null);
  const pick = (option: PersonOption | null) =>
    void navigate({
      search: (previous) => ({ ...previous, tab: "test", person: option?.id ?? "" }),
    });

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3 rounded-xl border border-border p-4">
        <h3 className="text-sm font-semibold">
          {person
            ? t("settings.permissions.test.card", { name: personName(person) })
            : t("settings.permissions.test.cardEmpty")}
        </h3>
        <EmployeeSearch
          label={t("settings.permissions.test.pick")}
          selectedId={person?.id ?? ""}
          onPick={pick}
        />
        {personId !== "" && !data && !error && <Skeleton className="h-9 w-56" />}
        {error && (
          <div role="alert" className="flex flex-col items-start gap-3">
            <p className="text-sm text-destructive">{t("settings.permissions.test.loadFailed")}</p>
            <Button type="button" variant="outline" onClick={() => void refetch()}>
              {t("settings.permissions.test.retry")}
            </Button>
          </div>
        )}
        {personId === "" && (
          <p className="text-sm text-muted-foreground">{t("settings.permissions.test.hint")}</p>
        )}
        {person?.permissionTest && (
          <TestCard
            person={person}
            test={person.permissionTest}
            profiles={profiles}
            objects={objects}
          />
        )}
      </section>

      {person?.permissionTest && (
        <TestGrids
          profileKeys={person.permissionTest.profiles}
          reach={person.permissionTest.reach}
          profiles={profiles}
          objects={objects}
          operations={operations}
        />
      )}
    </div>
  );
}

/** The card's profiles, what a person who hasn't joined gets, and the way to act as them. */
function TestCard({
  person,
  test,
  profiles,
  objects,
}: {
  person: TestedPerson;
  test: PermissionTest;
  profiles: readonly PermissionProfile[];
  objects: readonly ObjectEntry[];
}) {
  const labels = test.profiles.map(
    (key) => profiles.find((profile) => profile.key === key)?.label ?? key,
  );
  return (
    <div className="flex flex-col gap-3 border-t border-border pt-3">
      <p className="text-sm">
        {t("settings.permissions.test.profiles", { profiles: LIST.format(labels) })}
      </p>
      {/* The "Can … ?" line goes here. */}
      <PermissionCheck key={person.id} person={person} objects={objects} profiles={profiles} />
      {!test.joined && (
        <p className="text-[13px] text-muted-foreground">
          {t("settings.permissions.test.joining")}
        </p>
      )}
      <ActAsButton person={person} test={test} />
    </div>
  );
}

/** Act as the person, when the caller may; otherwise the button says why not. */
function ActAsButton({ person, test }: { person: TestedPerson; test: PermissionTest }) {
  const { me } = useRouteContext({ from: "/_authenticated" });
  const name = personName(person);
  // A toast, since acting as someone opens Today and takes this page with it.
  const { change: start, pending } = useActAs(person);
  const refusal = person.canActAs ? null : refusalOf(person, test, me.employee?.id ?? "");

  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        type="button"
        disabled={!person.canActAs || pending}
        title={refusal ?? undefined}
        onClick={() => start()}
      >
        <UserSwitch aria-hidden className="size-4" />
        {t("settings.permissions.test.actAs", { name })}
      </Button>
      {refusal && <p className="text-[13px] text-muted-foreground">{refusal}</p>}
    </div>
  );
}

/** Why Act as is off: it is oneself, the owner, or a person with a profile the caller doesn't hold. */
function refusalOf(person: TestedPerson, test: PermissionTest, viewerId: string): string {
  if (person.id === viewerId) return t("settings.permissions.test.actAsSelf");
  if (test.profiles.includes("OWNER")) return t("settings.permissions.test.actAsOwner");
  return t("settings.permissions.test.actAsProfiles");
}
