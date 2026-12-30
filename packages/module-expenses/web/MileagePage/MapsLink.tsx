import { ArrowSquareOut } from "@phosphor-icons/react";

import { t } from "../i18n";
import { type Journey, mapsUrl } from "../mileageText";

/** Opens the journey's route on Google Maps in a new tab. */
export function MapsLink({ journey }: { journey: Journey }) {
  return (
    <a
      href={mapsUrl(journey)}
      target="_blank"
      rel="noreferrer"
      className="flex w-fit shrink-0 items-center gap-1 text-sm underline underline-offset-2"
    >
      {t("mileage.checkOnMaps")}
      <ArrowSquareOut aria-hidden className="size-4" />
    </a>
  );
}
