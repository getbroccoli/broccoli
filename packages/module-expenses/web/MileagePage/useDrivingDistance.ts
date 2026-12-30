import { useQuery } from "@getbroccoli/web-sdk/data";
import { useState } from "react";

import { ExpenseSettingsDocument, MileageDistanceDocument } from "../__generated__/graphql";
import type { DrivingDistance } from "../mileageText";

import type { MileageValues } from "./mileageValues";

type Addresses = Pick<MileageValues, "origin" | "destination">;

/**
 * Google's driving distance between the form's addresses. `lookUp` asks when an address changed;
 * the answer goes as soon as an address changes again, and opening a saved journey asks nothing.
 */
export function useDrivingDistance(values: MileageValues): {
  /** Whether addresses go to Google: it is set up, and it does not drive bicycles. */
  sendsAddresses: boolean;
  loading: boolean;
  distance: DrivingDistance | null;
  lookUp: () => void;
} {
  const { data: settings } = useQuery(ExpenseSettingsDocument, { fetchPolicy: "cache-first" });
  const current = trimmed(values);
  const [opened] = useState(current);
  const [asked, setAsked] = useState<Addresses | null>(null);
  const sendsAddresses =
    settings?.expenseSettings.drivingDistanceAvailable === true && values.vehicle !== "BICYCLE";
  const shown = sendsAddresses && asked !== null && sameAddresses(asked, current);
  // Google's terms don't allow keeping its distance, not even in the cache.
  const { data, loading, error } = useQuery(MileageDistanceDocument, {
    variables: asked ?? current,
    skip: !shown,
    fetchPolicy: "no-cache",
  });

  return {
    sendsAddresses,
    loading: shown && loading,
    distance: shown ? (error ? NO_ANSWER : (data?.mileageDistance ?? null)) : null,
    lookUp: () => {
      if (current.origin === "" || current.destination === "") return;
      if (!sameAddresses(current, asked ?? opened)) setAsked(current);
    },
  };
}

const NO_ANSWER: DrivingDistance = { status: "DISTANCE_UNAVAILABLE", miles: null };

function trimmed({ origin, destination }: Addresses): Addresses {
  return { origin: origin.trim(), destination: destination.trim() };
}

function sameAddresses(a: Addresses, b: Addresses): boolean {
  return a.origin === b.origin && a.destination === b.destination;
}
