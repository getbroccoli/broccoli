import { useQuery } from "@apollo/client/react";
import { useRouteContext } from "@tanstack/react-router";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Skeleton,
  TableSearchField,
} from "@getbroccoli/web-sdk/ui";

import {
  ChangePermissionProfilesDocument,
  type ChangePermissionProfilesMutation,
  PermissionSettingsDocument,
  WhoHasItDocument,
} from "@/__generated__/graphql";
import {
  addEmployeeHistoryLines,
  EmployeeSearch,
  type PersonOption,
  personName,
  profileChangeFailure,
} from "@/features/employees";
import { forgetSession } from "@/apollo";
import { t } from "@/i18n";
import { SEARCH_MAX_LENGTH } from "@/lib/listPage";

import { forgetProfileHolders, type PermissionProfile } from "../cache";
import { HolderRow, type Holder } from "./HolderRow";

type Props = {
  profile: PermissionProfile;
};

/** Who holds a saved profile, who gave it and when, and ways to give it to one more person or remove it. */
export function WhoHasIt({ profile }: Props) {
  const { me } = useRouteContext({ from: "/_authenticated" });
  const [search, setSearch] = useState("");
  const [giving, setGiving] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const { data, previousData, error, refetch, fetchMore } = useQuery(WhoHasItDocument, {
    variables: { profile: profile.key, search: search || null, first: PAGE_SIZE },
    fetchPolicy: "cache-and-network",
    // Everyone has EMPLOYEE, and nobody holds OWNER as a stored profile.
    skip: !hasHolderList(profile.key),
  });
  const [changeProfiles, { loading: changing }] = usePayloadMutation(
    ChangePermissionProfilesDocument,
    {
      update: (cache, { data }) => {
        const changed = data?.employees.changePermissionProfiles;
        if (!changed || changed.error) return;
        if (changed.historyLines?.length) addEmployeeHistoryLines(cache, changed.historyLines);
        forgetProfileHolders(cache, profile.id);
        // The caller may have given or taken this profile from themselves.
        forgetSession();
      },
    },
  );
  const connection = data?.employees ?? previousData?.employees;
  const rows = connection?.edges.map(({ node }) => node) ?? [];
  // A holder's other profiles are named from the profiles already in the cache, not a new request.
  const { data: settings } = useQuery(PermissionSettingsDocument);
  const profileLabels = new Map<string, string>(
    (settings?.permissionProfiles.profiles ?? []).map(({ key, label }) => [key, label] as const),
  );

  const updateSearch = useCallback((query: string | undefined) => setSearch(query ?? ""), []);

  if (profile.key === "EMPLOYEE") {
    return <p className={SPECIAL_LINE}>{t("settings.permissions.who.employee")}</p>;
  }
  if (profile.key === "OWNER") {
    return <p className={SPECIAL_LINE}>{t("settings.permissions.who.owner")}</p>;
  }

  const give = (person: PersonOption | null) => {
    setGiving(false);
    if (!person) return;
    void changeProfiles({
      variables: { input: { employeeIds: [person.id], give: [profile.key] } },
    }).then(
      (payload) => toast(givenMessage(payload, person, profile.label)),
      (failure: unknown) =>
        toast.error(profileChangeFailure(failure, t("settings.permissions.who.giveFailed"))),
    );
  };

  const remove = (person: Holder) => {
    void changeProfiles({
      variables: { input: { employeeIds: [person.id], remove: [profile.key] } },
    }).then(
      () =>
        toast(
          t("settings.permissions.who.removed", {
            profile: profile.label,
            name: personName(person),
          }),
        ),
      (failure: unknown) =>
        toast.error(profileChangeFailure(failure, t("settings.permissions.who.removeFailed"))),
    );
  };

  const loadMore = () => {
    const cursor = connection?.pageInfo.endCursor;
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    void fetchMore({
      variables: { after: cursor },
      updateQuery: (current, { fetchMoreResult }) =>
        fetchMoreResult && current.employees.pageInfo.endCursor === cursor
          ? {
              employees: {
                ...fetchMoreResult.employees,
                edges: [...current.employees.edges, ...fetchMoreResult.employees.edges],
              },
            }
          : current,
    })
      .catch(() => toast.error(t("settings.permissions.who.loadFailed")))
      .finally(() => setLoadingMore(false));
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <TableSearchField
          query={search || undefined}
          onQueryChange={updateSearch}
          label={t("settings.permissions.who.search")}
          placeholder={t("settings.permissions.who.searchPlaceholder")}
          maxLength={SEARCH_MAX_LENGTH}
        />
        <Popover open={giving} onOpenChange={setGiving}>
          <PopoverTrigger render={<Button size="sm" className="ml-auto" disabled={changing} />}>
            {t("settings.permissions.who.give")}
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72 p-0">
            <EmployeeSearch
              label={t("settings.permissions.who.give")}
              selectedId=""
              noneLabel={t("settings.permissions.who.pick")}
              onPick={give}
            />
          </PopoverContent>
        </Popover>
      </div>

      {!connection ? (
        error ? (
          <div role="alert" className="flex flex-col items-start gap-3">
            <p className="text-sm text-destructive">{t("settings.permissions.who.loadFailed")}</p>
            <Button type="button" variant="outline" onClick={() => void refetch()}>
              {t("settings.permissions.who.retry")}
            </Button>
          </div>
        ) : (
          <Skeleton className="h-24 w-full" />
        )
      ) : rows.length === 0 ? (
        <p className="rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
          {search
            ? t("settings.permissions.who.noMatches", { query: search })
            : t("settings.permissions.who.empty")}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-sm">
            <thead className="text-left text-[11px] tracking-wide text-muted-foreground uppercase">
              <tr className="border-b border-border">
                <th scope="col" className="px-2 py-2 font-medium">
                  {t("settings.permissions.who.column.name")}
                </th>
                <th scope="col" className="px-2 py-2 font-medium">
                  {t("settings.permissions.who.column.jobTitle")}
                </th>
                <th scope="col" className="px-2 py-2 font-medium">
                  {t("settings.permissions.who.column.otherProfiles")}
                </th>
                <th scope="col" className="px-2 py-2 font-medium">
                  {t("settings.permissions.who.column.given")}
                </th>
                <th scope="col" className="px-2 py-2">
                  <span className="sr-only">{t("settings.permissions.column.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((person) => (
                <HolderRow
                  key={person.id}
                  holder={person}
                  profileKey={profile.key}
                  profileLabels={profileLabels}
                  meId={me.id}
                  busy={changing}
                  onRemove={remove}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {connection?.pageInfo.hasNextPage && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          disabled={loadingMore}
          onClick={loadMore}
        >
          {t("settings.permissions.who.more")}
        </Button>
      )}

      <p className="max-w-[90ch] text-[13px] text-muted-foreground">
        {t("settings.permissions.who.note")}
      </p>
    </div>
  );
}

type ChangePayload = ChangePermissionProfilesMutation["employees"]["changePermissionProfiles"];

function hasHolderList(key: string): boolean {
  return key !== "EMPLOYEE" && key !== "OWNER";
}

/** What a give did: a skip's reason, or whether the person already held it. */
function givenMessage(payload: ChangePayload, person: PersonOption, profile: string): string {
  const skipped = payload.skipped?.[0];
  if (skipped?.reason === "IS_OWNER") return t("settings.permissions.who.ownerSkipped");
  if (skipped?.reason === "NOT_INVITED_YET") {
    return t("settings.permissions.who.notInvited", { name: personName(person) });
  }
  const changed = (payload.historyLines ?? []).some(({ record }) => record?.id === person.id);
  return changed
    ? t("settings.permissions.who.gave", { profile, name: personName(person) })
    : t("settings.permissions.who.alreadyHas", { name: personName(person), profile });
}

/** How many holders one page of the list asks for. */
const PAGE_SIZE = 50;

/** The line a profile that everyone or only the owner has shows instead of a list. */
const SPECIAL_LINE = "rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground";
