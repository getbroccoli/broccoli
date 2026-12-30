import { useQuery } from "@getbroccoli/web-sdk/data";

import { MileageDistanceDocument, type MileageVehicle } from "../__generated__/graphql";
import { claimedMilesText } from "../mileageText";
import { MapsLink } from "../MileagePage/MapsLink";

type Props = {
  mileage: {
    origin: string;
    destination: string;
    returnJourney: boolean;
    miles: string;
    vehicle: MileageVehicle;
  };
};

/** What an approver checks on a journey: Google's miles when they differ from the claimed ones, and its route. */
export function ApprovedJourney({ mileage }: Props) {
  const { origin, destination, vehicle } = mileage;
  // Asked each time, as Google's terms don't allow keeping its distance.
  const { data } = useQuery(MileageDistanceDocument, {
    variables: { origin, destination },
    skip: vehicle === "BICYCLE",
    fetchPolicy: "no-cache",
  });
  const difference = data && claimedMilesText(data.mileageDistance, mileage);
  return (
    <div className="flex flex-col gap-2 text-sm">
      {difference && <p className="font-medium">{difference}</p>}
      <MapsLink journey={mileage} />
    </div>
  );
}
