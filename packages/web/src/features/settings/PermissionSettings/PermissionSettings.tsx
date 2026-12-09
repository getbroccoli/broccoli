import { useQuery } from "@apollo/client/react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import {
  Button,
  buttonVariants,
  cn,
  Skeleton,
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
} from "@broccoli/web-sdk/ui";

import { PermissionSettingsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { isCustomProfile } from "../cache";
import { ProfileGroup } from "./ProfileGroup";
import { TestPermissions } from "./TestPermissions";
import type { TestPermissionsSearch } from "./TestPermissions";

type TestTab = TestPermissionsSearch["tab"];

/** Settings › Permissions: the profile list, and a tab that tests what a person's profiles let them do. */
export function PermissionSettings() {
  // Profiles change from other admins' saves, so the list reloads whenever shown.
  const { data, error, refetch } = useQuery(PermissionSettingsDocument, {
    fetchPolicy: "cache-and-network",
  });
  const { tab } = useSearch({ from: "/_authenticated/settings/permissions" });
  const navigate = useNavigate({ from: "/settings/permissions" });
  const profiles = data?.permissionProfiles.profiles ?? [];
  const objects = data?.permissionProfiles.objects ?? [];
  const operations = data?.permissionProfiles.operations ?? [];
  const builtIn = profiles.filter((profile) => !isCustomProfile(profile));
  const custom = profiles.filter(isCustomProfile);
  const changeTab = (value: TestTab) =>
    void navigate({ search: (previous) => ({ ...previous, tab: value }) });

  return (
    <section aria-labelledby="permission-settings-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="permission-settings-title" className="text-lg font-semibold">
            {t("settings.permissions.title")}
          </h2>
          <p className="max-w-[62ch] text-sm text-muted-foreground">
            {t("settings.permissions.description")}
          </p>
        </div>
        <Link to="/settings/permissions/new" className={cn(buttonVariants({ variant: "outline" }))}>
          {t("settings.permissions.new")}
        </Link>
      </div>
      {data ? (
        <Tabs value={tab} onValueChange={changeTab} className="gap-4">
          <TabsList aria-label={t("settings.permissions.test.tabs")}>
            <TabsTab value="profiles" className="pt-2">
              {t("settings.permissions.title")}
            </TabsTab>
            <TabsTab value="test" className="pt-2">
              {t("settings.permissions.test.tab")}
            </TabsTab>
          </TabsList>
          <TabsPanel value="profiles" className="flex flex-col gap-7">
            <ProfileGroup
              title={t("settings.permissions.builtIn")}
              hint={t("settings.permissions.builtInHint")}
              profiles={builtIn}
              objects={objects}
              operations={operations}
              empty={t("settings.permissions.noProfiles")}
              onRefresh={() => void refetch()}
            />
            <ProfileGroup
              title={t("settings.permissions.custom")}
              profiles={custom}
              objects={objects}
              operations={operations}
              empty={t("settings.permissions.empty")}
              onRefresh={() => void refetch()}
            />
          </TabsPanel>
          <TabsPanel value="test">
            <TestPermissions profiles={profiles} objects={objects} operations={operations} />
          </TabsPanel>
        </Tabs>
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm text-destructive">{t("settings.permissions.loadFailed")}</p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
            {t("settings.permissions.retry")}
          </Button>
        </div>
      ) : (
        <Skeleton className="h-[160px] rounded-xl" />
      )}
    </section>
  );
}
