import { useQuery } from "@apollo/client/react";
import { CaretDown, UserSwitch } from "@phosphor-icons/react";
import { useState } from "react";
import { useNavigate, useRouteContext, useSearch } from "@tanstack/react-router";
import {
  Button,
  cn,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Skeleton,
} from "@getbroccoli/web-sdk/ui";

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

const TEST_AS_ID = "test-permissions-test-as";
const PICKER_ID = "test-permissions-person";

/** Settings → Permissions → Test permissions: pick a person and see what their profiles let them see and do. */
export function TestPermissions({ profiles, objects, operations }: Props) {
  const { person: personId } = useSearch({ from: "/_authenticated/settings/permissions" });
  const navigate = useNavigate({ from: "/settings/permissions" });
  const { data, error, refetch } = useQuery(PermissionTestDocument, {
    variables: { id: personId },
    skip: personId === "",
    // Computed on the server from profiles and people, which no nudge names.
    fetchPolicy: "cache-and-network",
  });
  // The person shown stays, faded, while the next one loads, so the check keeps its question; clearing or a failed load drops them.
  const [kept, setKept] = useState<TestedPerson | null>(null);
  const person = personId === "" || error ? null : (data?.employee ?? kept);
  const loading = personId !== "" && !data && !error;
  const pick = (option: PersonOption | null) => {
    setKept(option ? person : null);
    void navigate({
      search: (previous) => ({ ...previous, tab: "test", person: option?.id ?? "" }),
    });
  };

  return (
    <div className="flex flex-col gap-6" aria-busy={loading}>
      <section className="flex flex-col rounded-xl border border-border">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4">
          <span id={TEST_AS_ID} className="text-sm text-muted-foreground">
            {t("settings.permissions.test.testAs")}
          </span>
          <PersonPicker person={person} onPick={pick} />
          {loading && !person && <Skeleton className="h-5 w-32" />}
          {person?.permissionTest && (
            <span className="text-sm text-muted-foreground">
              {profileLabels(person.permissionTest, profiles)}
            </span>
          )}
          {person?.permissionTest && (
            <div className="ms-auto">
              <ActAsButton person={person} test={person.permissionTest} loading={loading} />
            </div>
          )}
        </div>
        {error && (
          <div role="alert" className="flex flex-col items-start gap-3 border-t border-border p-4">
            <p className="text-sm text-destructive">{t("settings.permissions.test.loadFailed")}</p>
            <Button type="button" variant="outline" onClick={() => void refetch()}>
              {t("settings.permissions.test.retry")}
            </Button>
          </div>
        )}
        {personId === "" && (
          <p className="border-t border-border p-4 text-sm text-muted-foreground">
            {t("settings.permissions.test.hint")}
          </p>
        )}
        {person?.permissionTest && (
          <div
            inert={loading}
            className={cn(
              "flex flex-col gap-2 border-t border-border p-4",
              loading && "opacity-60",
            )}
          >
            {/* Not keyed on the person: picking someone else keeps the question. */}
            <PermissionCheck person={person} objects={objects} profiles={profiles} />
            {!person.permissionTest.joined && (
              <p className="text-[13px] text-muted-foreground">
                {t("settings.permissions.test.joining")}
              </p>
            )}
          </div>
        )}
      </section>

      {person?.permissionTest && (
        <div inert={loading} className={cn(loading && "opacity-60")}>
          <TestGrids
            profileKeys={person.permissionTest.profiles}
            reach={person.permissionTest.reach}
            profiles={profiles}
            objects={objects}
            operations={operations}
          />
        </div>
      )}
    </div>
  );
}

/** The person being tested, as a compact button that opens the people search. */
function PersonPicker({
  person,
  onPick,
}: {
  person: TestedPerson | null;
  onPick: (option: PersonOption | null) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={PICKER_ID}
        aria-labelledby={`${TEST_AS_ID} ${PICKER_ID}`}
        render={<Button type="button" variant="outline" className="justify-between" />}
      >
        {person ? personName(person) : t("settings.permissions.test.pickPerson")}
        <CaretDown aria-hidden className="size-3.5 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-0">
        <EmployeeSearch
          label={t("settings.permissions.test.pick")}
          selectedId={person?.id ?? ""}
          onPick={(option) => {
            onPick(option);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/** The profiles a person holds, by label, as one list. */
function profileLabels(test: PermissionTest, profiles: readonly PermissionProfile[]): string {
  return LIST.format(
    test.profiles.map((key) => profiles.find((profile) => profile.key === key)?.label ?? key),
  );
}

/** Act as the person, when the caller may; otherwise the button says why not. Disabled while the next person loads. */
function ActAsButton({
  person,
  test,
  loading,
}: {
  person: TestedPerson;
  test: PermissionTest;
  loading: boolean;
}) {
  const { me } = useRouteContext({ from: "/_authenticated" });
  const name = personName(person);
  // A toast, since acting as someone opens Today and takes this page with it.
  const { change: start, pending } = useActAs(person);
  const refusal = person.canActAs ? null : refusalOf(person, test, me.employee?.id ?? "");

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant="outline"
        type="button"
        disabled={!person.canActAs || pending || loading}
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

/** Why Act as is off: it is oneself, the owner, or, unless the caller is the owner, a person with a profile they don't hold. */
function refusalOf(person: TestedPerson, test: PermissionTest, viewerId: string): string {
  if (person.id === viewerId) return t("settings.permissions.test.actAsSelf");
  if (test.profiles.includes("OWNER")) return t("settings.permissions.test.actAsOwner");
  return t("settings.permissions.test.actAsProfiles");
}
