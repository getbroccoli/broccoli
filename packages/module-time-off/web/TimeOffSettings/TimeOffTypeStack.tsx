import { useQuery } from "@getbroccoli/web-sdk/data";
import { useEffect, useRef } from "react";
import { Drawer, DrawerPlaceholder } from "@getbroccoli/web-sdk/ui";

import { TimeOffSettingsDocument } from "../__generated__/graphql";
import { t } from "../i18n";

import { TimeOffTypeRecord } from "./TimeOffTypeRecord";

type Props = {
  timeOffTypeId: string;
  onClose: () => void;
};

/** One time off type over the list: its name, look and privacy, edited in place. */
export function TimeOffTypeStack({ timeOffTypeId, onClose }: Props) {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // The list under the panel loads the same query, so opening a row reads it from the cache.
  const { data, error, loading, refetch } = useQuery(TimeOffSettingsDocument);
  const type = data?.timeOffSettings.timeOffTypes.find(
    ({ timeOffType }) => timeOffType.id === timeOffTypeId,
  )?.timeOffType;

  return (
    <Drawer onClose={onClose}>
      {type ? (
        // A saved change starts the form again from the saved values.
        <TimeOffTypeRecord
          key={JSON.stringify(type)}
          type={type}
          onDeleted={() => {
            if (mounted.current) onClose();
          }}
        />
      ) : (
        <DrawerPlaceholder
          loading={loading}
          message={t(error ? "settings.timeOff.loadFailed" : "settings.timeOff.notFound")}
          onRetry={error && (() => void refetch())}
        />
      )}
    </Drawer>
  );
}
