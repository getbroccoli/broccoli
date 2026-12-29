import { useQuery } from "@apollo/client/react";
import { useRouterState } from "@tanstack/react-router";
import { Drawer, DrawerPlaceholder } from "@getbroccoli/web-sdk/ui";

import { LocationSettingsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { LocationEditor } from "./LocationEditor";

type Props = {
  /** Null: a new location. */
  locationId: string | null;
  onClose: () => void;
};

/** One location over the table, or a new one: its name and the terms its new people start on. */
export function LocationStack({ locationId, onClose }: Props) {
  const locationKey = useRouterState({
    select: ({ resolvedLocation }) => resolvedLocation?.state.__TSR_key,
  });
  const { data, error, loading, refetch } = useQuery(LocationSettingsDocument);
  const location = data?.locations.find(({ id }) => id === locationId) ?? null;

  if (data && (locationId === null || location)) {
    return (
      <LocationEditor
        key={`${locationId ?? "new"}:${locationKey}`}
        location={location}
        allTerms={data.allTerms}
        onClose={onClose}
      />
    );
  }
  return (
    <Drawer loading={loading} onClose={onClose}>
      <DrawerPlaceholder
        loading={loading}
        message={t(error ? "settings.locations.loadFailed" : "settings.locations.notFound")}
        onRetry={error && (() => void refetch())}
      />
    </Drawer>
  );
}
