import { useQuery } from "@apollo/client/react";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";

import { ModuleOptionsSettingsDocument } from "@/__generated__/graphql";
import { RecordHistory } from "@/features/records";
import { t } from "@/i18n";

import { moduleOptionsDescription } from "./moduleOptionsDescription";
import { ModuleOptionsForm } from "./ModuleOptionsForm";

type Props = {
  moduleId: string;
};

/** A module's Settings page: the options it declares, and their history below. */
export function ModuleOptionsSettings({ moduleId }: Props) {
  // Another session or an agent may have changed the values since the page was last open.
  const { data, error, refetch } = useQuery(ModuleOptionsSettingsDocument, {
    fetchPolicy: "cache-and-network",
  });
  const moduleOptions = data?.moduleOptions.find(({ id }) => id === moduleId);

  return (
    <section aria-labelledby="module-options-title" className="flex max-w-2xl flex-col gap-4">
      {moduleOptions ? (
        <>
          <h2 id="module-options-title" className="text-lg font-semibold break-words">
            {moduleOptions.label}
          </h2>
          {/* A new form per module, so its draft starts from that module's values. */}
          <ModuleOptionsForm key={moduleOptions.id} moduleOptions={moduleOptions} />
          <RecordHistory
            recordType="MODULE_OPTIONS"
            recordId={moduleOptions.id}
            description={moduleOptionsDescription(moduleOptions.options)}
          />
        </>
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm text-destructive">{t("settings.moduleOptions.loadFailed")}</p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
            {t("settings.moduleOptions.retry")}
          </Button>
        </div>
      ) : (
        <Skeleton className="h-[240px] rounded-xl" />
      )}
    </section>
  );
}
