import { type AutosaveRules, mergeFields, type Problems } from "../autosave";
import { t } from "../i18n";
import { milesTenths } from "../mileageText";

import { isPassengerCount, type MileageValues } from "./mileageValues";

/** How a journey's fields save by themselves. */
export const mileageAutosave: AutosaveRules<MileageValues> = {
  problems: journeyProblems,
  isPick: (before, after) =>
    before.returnJourney !== after.returnJourney ||
    before.vehicle !== after.vehicle ||
    before.spendDate !== after.spendDate,
  merge: mergeFields,
};

function journeyProblems({ origin, destination, miles, passengers }: MileageValues): Problems {
  return {
    ...(origin.trim() === "" && { origin: { text: t("mileage.originRequired"), input: origin } }),
    ...(destination.trim() === "" && {
      destination: { text: t("mileage.destinationRequired"), input: destination },
    }),
    ...(milesTenths(miles) === null && {
      miles: { text: t("mileage.milesInvalid"), input: miles },
    }),
    ...(!isPassengerCount(passengers) && {
      passengers: { text: t("mileage.passengersInvalid"), input: passengers },
    }),
  };
}
