import { useQuery } from "@apollo/client/react";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";

import { GoogleMapsSettingsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { GoogleMapsForm } from "./GoogleMapsForm";

const KEY_GUIDE_URL = "https://developers.google.com/maps/documentation/routes/get-api-key";

/** The Settings page's Google Maps section: the self-hosted workspace's own key for driving distances. */
export function GoogleMapsSettings() {
  const { data: current, previousData, error, refetch } = useQuery(GoogleMapsSettingsDocument);
  // A save clears the cache; the form stays in place until the new answer.
  const data = current ?? previousData;

  return (
    <section className="flex max-w-2xl flex-col gap-4">
      <p className="text-sm text-muted-foreground">{t("settings.googleMaps.description")}</p>
      {data ? (
        data.setup.googleMaps ? (
          <>
            <div className="flex flex-col gap-2 text-sm">
              <ol className="flex list-decimal flex-col gap-1 pl-5">
                <li>{t("settings.googleMaps.stepRoutesApi")}</li>
                <li>{t("settings.googleMaps.stepKey")}</li>
                <li>{t("settings.googleMaps.stepQuota")}</li>
              </ol>
              <a
                href={KEY_GUIDE_URL}
                target="_blank"
                rel="noreferrer"
                className="w-fit font-medium text-foreground underline underline-offset-2"
              >
                {t("settings.googleMaps.guide")}
              </a>
            </div>
            <GoogleMapsForm hasKey={data.setup.googleMaps.hasKey} />
          </>
        ) : (
          <p className="text-sm">{t("settings.googleMaps.notHere")}</p>
        )
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm text-destructive">{t("settings.googleMaps.loadFailed")}</p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
            {t("settings.googleMaps.retry")}
          </Button>
        </div>
      ) : (
        <Skeleton className="h-[180px] rounded-xl" />
      )}
    </section>
  );
}
